import dbConnect from "@/lib/dbConnect";
import ChartDashboard from "@/models/ChartDashboards";
import Chart from "@/models/Charts";
import DataSet from "@/models/DataSets";
import mongoose from "mongoose";
import { getLoginSession } from "@/lib/auth";
import { requirePaidMember } from "@/lib/requirePaidMember";
import { isValidChartEmbedSlug, normalizeChartEmbedSlug } from "@/lib/chartEmbedSlug";
import { validateDashboardPublishSeo } from "@/lib/dashboardPublishSeo";
import {
  resolveDatasetLiveBacked,
  liveBackedDashboardFields,
} from "@/lib/liveFeeds/publicLiveConfig";
import { writeChartDashboard } from "@/lib/server/chartDashboardSave";
import { expectedRevisionOf, withDocumentRevision } from "@/lib/workspaceRevision";

function collectChartIdsFromLayoutWithValidation(layout) {
  const ids = new Set();
  if (!layout || typeof layout !== "object") return ids;
  const rows = Array.isArray(layout.rows) ? layout.rows : [];
  for (const row of rows) {
    if (!row || row.type !== "cards" || !Array.isArray(row.columns)) continue;
    for (const col of row.columns) {
      if (col?.chart_id && mongoose.Types.ObjectId.isValid(String(col.chart_id))) {
        ids.add(String(col.chart_id));
      }
    }
  }
  return ids;
}

export default async function handler(req, res) {
  const {
    query: { id },
    method,
  } = req;

  await dbConnect();

  if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
    return res.status(400).json({ success: false, message: "Invalid id" });
  }

  switch (method) {
    case "GET": {
      try {
        let session;
        try {
          session = await getLoginSession(req);
        } catch {
          session = null;
        }
        if (!session?.userId) {
          return res.status(401).json({ success: false, message: "Unauthorized" });
        }
        const dash = await ChartDashboard.findById(id).lean();
        if (!dash) {
          return res.status(404).json({ success: false, message: "Dashboard not found" });
        }
        if (String(dash.user_id) !== String(session.userId)) {
          return res.status(403).json({ success: false, message: "Forbidden" });
        }
        return res.status(200).json({ success: true, data: withDocumentRevision(dash) });
      } catch (e) {
        return res.status(400).json({ success: false });
      }
    }
    case "PUT": {
      try {
        let session;
        try {
          session = await getLoginSession(req);
        } catch {
          session = null;
        }
        if (!session?.userId) {
          return res.status(401).json({ success: false, message: "Unauthorized" });
        }
        const dash = await ChartDashboard.findById(id);
        if (!dash) {
          return res.status(404).json({ success: false, message: "Dashboard not found" });
        }
        if (String(dash.user_id) !== String(session.userId)) {
          return res.status(403).json({ success: false, message: "Forbidden" });
        }
        if (!(await requirePaidMember(req, res, { allowFreeRun: true }))) return;

        const wantsEmbed =
          Object.prototype.hasOwnProperty.call(req.body, "public_slug") ||
          Object.prototype.hasOwnProperty.call(req.body, "is_public");

        const $set = { last_edited_date: new Date() };
        if (typeof req.body.dashboard_name === "string") $set.dashboard_name = req.body.dashboard_name;
        if (typeof req.body.seo_title === "string") $set.seo_title = req.body.seo_title;
        if (Array.isArray(req.body.tags)) {
          $set.tags = req.body.tags
            .filter((t) => typeof t === "string" && t.trim())
            .map((t) => t.trim())
            .slice(0, 30);
        }
        if (Array.isArray(req.body.keywords)) {
          $set.keywords = req.body.keywords
            .filter((t) => typeof t === "string" && t.trim())
            .map((t) => t.trim())
            .slice(0, 30);
        }
        if (typeof req.body.page_heading === "string") $set.page_heading = req.body.page_heading;
        if (typeof req.body.page_subheading === "string") $set.page_subheading = req.body.page_subheading;
        if (req.body.layout && typeof req.body.layout === "object") $set.layout = req.body.layout;
        if (req.body.theme && typeof req.body.theme === "object") $set.theme = req.body.theme;

        /** @type {object | null} */
        let dataSetForLive = null;
        if (req.body.data_set_id && mongoose.Types.ObjectId.isValid(String(req.body.data_set_id))) {
          const ds = await DataSet.findById(req.body.data_set_id).lean();
          if (!ds || String(ds.user_id) !== String(session.userId)) {
            return res.status(400).json({ success: false, message: "Invalid data_set_id" });
          }
          $set.data_set_id = req.body.data_set_id;
          dataSetForLive = ds;
        }

        const layoutForValidation = $set.layout !== undefined ? $set.layout : dash.layout;
        const chartIds = collectChartIdsFromLayoutWithValidation(layoutForValidation);
        for (const cid of chartIds) {
          const ch = await Chart.findById(cid).lean();
          if (!ch || String(ch.user_id) !== String(session.userId)) {
            return res.status(400).json({
              success: false,
              message: `Chart ${cid} not found or not owned by you`,
            });
          }
        }

        // Public on-demand live when the linked project has event-candlesticks sheets.
        const liveDataSetId = String($set.data_set_id || dash.data_set_id || "").trim();
        if (liveDataSetId) {
          const liveBacked = await resolveDatasetLiveBacked(liveDataSetId, {
            dataSheets: dataSetForLive?.data_sheets,
          });
          Object.assign($set, liveBackedDashboardFields(liveBacked));
        }

        if (wantsEmbed) {
          const pub = !!req.body.is_public;
          const raw = normalizeChartEmbedSlug(
            req.body.public_slug != null
              ? String(req.body.public_slug)
              : String(dash.public_slug || ""),
          );

          // Empty slug = unpublish (private draft). Slug + is_public false = private published.
          if (!raw) {
            $set.is_public = false;
            const written = await writeChartDashboard(ChartDashboard, {
              id,
              userId: session.userId,
              $set,
              $unset: { public_slug: "" },
              expectedRevision: expectedRevisionOf(req.body),
            });
            if (!written.ok) {
              return res.status(written.status).json({
                success: false,
                message: written.message,
                ...(written.document_revision != null ? { data: { document_revision: written.document_revision } } : {}),
              });
            }
            return res.status(200).json({ success: true, data: written.data });
          }

          if (!isValidChartEmbedSlug(raw)) {
            return res.status(400).json({
              success: false,
              message: "Invalid public slug (use lowercase letters, numbers, hyphens).",
            });
          }

          if (pub) {
            const seoError = validateDashboardPublishSeo({
              layout: layoutForValidation,
              page_heading:
                $set.page_heading !== undefined ? $set.page_heading : dash.page_heading,
              page_subheading:
                $set.page_subheading !== undefined ? $set.page_subheading : dash.page_subheading,
            });
            if (seoError) {
              return res.status(400).json({ success: false, message: seoError });
            }
          }

          const dup = await ChartDashboard.findOne({
            user_id: dash.user_id,
            public_slug: raw,
            _id: { $ne: dash._id },
          }).lean();
          if (dup) {
            return res.status(409).json({
              success: false,
              message: "That slug is already used for one of your dashboards.",
            });
          }

          $set.is_public = pub;
          $set.public_slug = raw;
          // First time a slug is assigned (private or public) stamps published_at.
          if (!dash.published_at) {
            $set.published_at = new Date();
          }
        }

        const written = await writeChartDashboard(ChartDashboard, {
          id,
          userId: session.userId,
          $set,
          expectedRevision: expectedRevisionOf(req.body),
        });
        if (!written.ok) {
          return res.status(written.status).json({
            success: false,
            message: written.message,
            ...(written.document_revision != null ? { data: { document_revision: written.document_revision } } : {}),
          });
        }
        return res.status(200).json({ success: true, data: written.data });
      } catch (e) {
        return res.status(400).json({ success: false, message: e.message });
      }
    }
    case "DELETE": {
      try {
        let session;
        try {
          session = await getLoginSession(req);
        } catch {
          session = null;
        }
        if (!session?.userId) {
          return res.status(401).json({ success: false, message: "Unauthorized" });
        }
        const dash = await ChartDashboard.findById(id);
        if (!dash) {
          return res.status(404).json({ success: false, message: "Dashboard not found" });
        }
        if (String(dash.user_id) !== String(session.userId)) {
          return res.status(403).json({ success: false, message: "Forbidden" });
        }
        await ChartDashboard.findByIdAndDelete(id);
        return res.status(200).json({ success: true, message: "Deleted" });
      } catch (e) {
        return res.status(400).json({ success: false });
      }
    }
    default:
      res.setHeader("Allow", ["GET", "PUT", "DELETE"]);
      return res.status(405).end(`Method ${method} Not Allowed`);
  }
}
