/**
 * Layer stack for confirm prompts (placement / sample / series browse / Members only).
 *
 * Body-portaled prompts must clear IntegrationConnectDialog (`z-[560]`) and
 * FeatureTip (`z-[580]`). Prefer `portal={false}` inside the connect build UI so
 * prompts cover EnrichStep in-dialog and do not fight that stack at all.
 */
export const VIEWPORT_OVERLAY_Z_CLASS = "z-[700]";

/** Local stacking inside IntegrationBuildWorkspace (`relative`); above aside/preview. */
export const CONTAINED_OVERLAY_Z_CLASS = "z-[100]";
