import dbConnect from "@/lib/dbConnect";
import WorkspaceDashboard from "@/models/WorkspaceDashboards";
import { sessionUserId } from "@/lib/server/workspaceProjects";
import { chartSheetsFromTabs } from "@/lib/chartSources";

/** Read-only list of the signed-in user's projects, or the data sheets of one of them (`?project=id`). */
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }
  const userId = await sessionUserId(req);
  if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

  try {
    await dbConnect();
  } catch {
    return res.status(503).json({ success: false, message: "Dashboard storage is unavailable." });
  }

  try {
    const project = req.query.project;
    if (project === undefined) {
      const docs = await WorkspaceDashboard.find({ user_id: userId })
        .sort({ updatedAt: -1 })
        .select({ name: 1, kind: 1 })
        .lean();
      return res.status(200).json({
        success: true,
        data: docs.map((doc) => ({
          id: String(doc._id),
          name: String(doc.name || "").trim() || "Untitled",
          kind: doc.kind || "dashboard",
        })),
      });
    }
    if (typeof project !== "string" || !/^[a-f\d]{24}$/i.test(project)) {
      return res.status(404).json({ success: false, message: "Project not found" });
    }
    const doc = await WorkspaceDashboard.findOne({ _id: project, user_id: userId })
      .select({ name: 1, tabs: 1, blocks: 1, tables: 1 })
      .lean();
    if (!doc) return res.status(404).json({ success: false, message: "Project not found" });
    return res.status(200).json({
      success: true,
      data: {
        id: String(doc._id),
        name: String(doc.name || "").trim() || "Untitled",
        sheets: chartSheetsFromTabs(doc.blocks, doc.tabs, doc.tables, req.query.full === "1" ? 1000 : 50),
      },
    });
  } catch {
    return res.status(500).json({ success: false, message: "Could not load projects." });
  }
}
