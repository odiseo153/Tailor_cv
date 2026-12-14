-- DropForeignKey
ALTER TABLE "Subscription" DROP CONSTRAINT "Subscription_userId_fkey";

-- DropForeignKey
ALTER TABLE "PaymentMethod" DROP CONSTRAINT "PaymentMethod_userId_fkey";

-- DropForeignKey
ALTER TABLE "user_balance" DROP CONSTRAINT "user_balance_userId_fkey";

-- DropForeignKey
ALTER TABLE "balance_histories" DROP CONSTRAINT "balance_histories_user_id_fkey";

-- DropIndex
DROP INDEX "User_stripeCustomerId_key";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "stripeCustomerId";

-- AlterTable
ALTER TABLE "cv_histories" DROP COLUMN "user_balanceId";

-- AlterTable
ALTER TABLE "UserFavoriteTemplate" DROP COLUMN "user_balanceId";

-- DropTable
DROP TABLE "Subscription";

-- DropTable
DROP TABLE "PaymentMethod";

-- DropTable
DROP TABLE "SubscriptionPlan";

-- DropTable
DROP TABLE "user_balance";

-- DropTable
DROP TABLE "balance_histories";

