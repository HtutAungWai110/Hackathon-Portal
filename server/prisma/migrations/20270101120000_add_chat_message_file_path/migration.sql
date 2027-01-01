-- AlterTable
ALTER TABLE "ChatMessage" ADD COLUMN     "file_path" TEXT[] DEFAULT ARRAY[]::TEXT[];
