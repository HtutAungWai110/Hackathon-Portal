-- CreateEnum
CREATE TYPE "ChatNoticeKind" AS ENUM ('CHANNEL_CREATED', 'ADDED_TO_CHANNEL');

-- CreateTable
CREATE TABLE "ChatNotice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "actorId" TEXT,
    "kind" "ChatNoticeKind" NOT NULL,
    "message" TEXT NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChatNotice_userId_read_createdAt_idx" ON "ChatNotice"("userId", "read", "createdAt");

-- CreateIndex
CREATE INDEX "ChatNotice_channelId_idx" ON "ChatNotice"("channelId");

-- CreateIndex
CREATE INDEX "ChatNotice_actorId_idx" ON "ChatNotice"("actorId");

-- AddForeignKey
ALTER TABLE "ChatNotice" ADD CONSTRAINT "ChatNotice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatNotice" ADD CONSTRAINT "ChatNotice_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatNotice" ADD CONSTRAINT "ChatNotice_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChatChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
