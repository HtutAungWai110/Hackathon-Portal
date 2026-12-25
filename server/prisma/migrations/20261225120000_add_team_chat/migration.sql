-- CreateTable
CREATE TABLE "ChatChannel" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChatChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "publicKeyJwk" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatKeyEpoch" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "creatorUserId" TEXT NOT NULL,
    "creatorDeviceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatKeyEpoch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatKeyEnvelope" (
    "id" TEXT NOT NULL,
    "epochId" TEXT NOT NULL,
    "recipientUserId" TEXT NOT NULL,
    "recipientDeviceId" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "ciphertext" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatKeyEnvelope_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "senderDeviceId" TEXT NOT NULL,
    "epochId" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "ciphertext" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChatChannel_teamId_key" ON "ChatChannel"("teamId");

-- CreateIndex
CREATE INDEX "ChatChannel_createdById_idx" ON "ChatChannel"("createdById");

-- CreateIndex
CREATE INDEX "ChatDevice_userId_idx" ON "ChatDevice"("userId");

-- CreateIndex
CREATE INDEX "ChatKeyEpoch_channelId_createdAt_idx" ON "ChatKeyEpoch"("channelId", "createdAt");

-- CreateIndex
CREATE INDEX "ChatKeyEpoch_creatorUserId_idx" ON "ChatKeyEpoch"("creatorUserId");

-- CreateIndex
CREATE INDEX "ChatKeyEpoch_creatorDeviceId_idx" ON "ChatKeyEpoch"("creatorDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "ChatKeyEnvelope_epochId_recipientDeviceId_key" ON "ChatKeyEnvelope"("epochId", "recipientDeviceId");

-- CreateIndex
CREATE INDEX "ChatKeyEnvelope_recipientDeviceId_idx" ON "ChatKeyEnvelope"("recipientDeviceId");

-- CreateIndex
CREATE INDEX "ChatKeyEnvelope_recipientUserId_idx" ON "ChatKeyEnvelope"("recipientUserId");

-- CreateIndex
CREATE INDEX "ChatMessage_channelId_createdAt_idx" ON "ChatMessage"("channelId", "createdAt");

-- CreateIndex
CREATE INDEX "ChatMessage_senderId_idx" ON "ChatMessage"("senderId");

-- CreateIndex
CREATE INDEX "ChatMessage_senderDeviceId_idx" ON "ChatMessage"("senderDeviceId");

-- CreateIndex
CREATE INDEX "ChatMessage_epochId_idx" ON "ChatMessage"("epochId");

-- AddForeignKey
ALTER TABLE "ChatChannel" ADD CONSTRAINT "ChatChannel_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatChannel" ADD CONSTRAINT "ChatChannel_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatDevice" ADD CONSTRAINT "ChatDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatKeyEpoch" ADD CONSTRAINT "ChatKeyEpoch_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChatChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatKeyEpoch" ADD CONSTRAINT "ChatKeyEpoch_creatorUserId_fkey" FOREIGN KEY ("creatorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatKeyEpoch" ADD CONSTRAINT "ChatKeyEpoch_creatorDeviceId_fkey" FOREIGN KEY ("creatorDeviceId") REFERENCES "ChatDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatKeyEnvelope" ADD CONSTRAINT "ChatKeyEnvelope_epochId_fkey" FOREIGN KEY ("epochId") REFERENCES "ChatKeyEpoch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatKeyEnvelope" ADD CONSTRAINT "ChatKeyEnvelope_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatKeyEnvelope" ADD CONSTRAINT "ChatKeyEnvelope_recipientDeviceId_fkey" FOREIGN KEY ("recipientDeviceId") REFERENCES "ChatDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChatChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_senderDeviceId_fkey" FOREIGN KEY ("senderDeviceId") REFERENCES "ChatDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_epochId_fkey" FOREIGN KEY ("epochId") REFERENCES "ChatKeyEpoch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
