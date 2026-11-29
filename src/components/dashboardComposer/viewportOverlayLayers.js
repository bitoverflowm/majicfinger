/**
 * Layer stack for body-portaled confirm prompts used from the integration build
 * dialog (placement / sample / series browse / Members only).
 *
 * Must clear IntegrationConnectDialog (`z-[560]`) and FeatureTip (`z-[580]`),
 * otherwise Save-and-run prompts sit under the tip card (e.g. Same tab).
 */
export const VIEWPORT_OVERLAY_Z_CLASS = "z-[590]";
