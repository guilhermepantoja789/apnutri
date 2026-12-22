-- Performance indexes (APN-7): trigram partial GIN index for active foods and
-- composite temporal DESC indexes for cursor pagination on feed, community, chat,
-- consent records and audit logs.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Ensure trigram GIN indexes exist on Food and FoodAlias (idempotent)
CREATE INDEX IF NOT EXISTS "Food_searchName_trgm_idx"
  ON "Food" USING GIN ("searchName" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "Food_active_searchName_trgm_idx"
  ON "Food" USING GIN ("searchName" gin_trgm_ops)
  WHERE "active" = true;

CREATE INDEX IF NOT EXISTS "FoodAlias_term_trgm_idx"
  ON "FoodAlias" USING GIN ("term" gin_trgm_ops);

-- Composite B-tree indexes matching ORDER BY / cursor pagination patterns
CREATE INDEX IF NOT EXISTS "Food_active_priority_name_idx"
  ON "Food"("active", "priority" DESC, "name" ASC);

CREATE INDEX IF NOT EXISTS "DirectMessage_threadId_createdAt_desc_idx"
  ON "DirectMessage"("threadId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "FeedPost_published_archived_pinned_createdAt_desc_idx"
  ON "FeedPost"("published", "archived", "pinned" DESC, "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "CommunityPost_hidden_createdAt_desc_idx"
  ON "CommunityPost"("hidden", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "ConsentRecord_userId_grantedAt_desc_idx"
  ON "ConsentRecord"("userId", "grantedAt" DESC);

CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_desc_idx"
  ON "AuditLog"("createdAt" DESC);

CREATE INDEX IF NOT EXISTS "AuditLog_userId_createdAt_desc_idx"
  ON "AuditLog"("userId", "createdAt" DESC);
