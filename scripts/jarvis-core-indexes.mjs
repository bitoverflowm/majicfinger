#!/usr/bin/env node
/**
 * Additive index ensure for Jarvis core collections. Dry-run by default.
 *
 *   node --import ./scripts/register-alias.mjs ./scripts/jarvis-core-indexes.mjs
 *   node --import ./scripts/register-alias.mjs ./scripts/jarvis-core-indexes.mjs --apply
 */
const apply = process.argv.includes("--apply");

const indexes = [
  "JarvisSession { session_id unique, user_id }",
  "JarvisConversation { conversation_id unique, user_id }",
  "JarvisMessage { message_id unique, conversation_id+createdAt }",
  "JarvisRun { run_id unique, user_id }",
  "JarvisJob { job_id unique, status+lease_until }",
  "JarvisEvent { event_id unique, run_id+occurred_at }",
  "JarvisIdempotency { key unique }",
  "JarvisCreditReservation { key unique, actor_user_id+operation_id unique }",
  "JarvisConfirmation { token unique }",
];

if (!apply) {
  console.log(JSON.stringify({ dryRun: true, indexes }, null, 2));
  process.exit(0);
}

const { ensureJarvisIndexes } = await import("../src/lib/jarvis/core/stores/mongo.js");
const result = await ensureJarvisIndexes();
console.log(JSON.stringify({ dryRun: false, ...result, indexes }, null, 2));
