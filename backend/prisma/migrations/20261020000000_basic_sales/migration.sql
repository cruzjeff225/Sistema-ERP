-- El esquema anterior de ventas nunca tuvo un servicio que lo llenara. Si hubiera filas, se detiene en vez de perderlas.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "sales") OR EXISTS (SELECT 1 FROM "sale_items") THEN
    RAISE EXCEPTION 'Hay ventas registradas con el esquema anterior; migrelas antes de aplicar este cambio';
  END IF;
END $$;

-- DropForeignKey
ALTER TABLE "sale_items" DROP CONSTRAINT "sale_items_id_product_fkey";

-- DropForeignKey
ALTER TABLE "sale_items" DROP CONSTRAINT "sale_items_id_sale_fkey";

-- DropForeignKey
ALTER TABLE "sales" DROP CONSTRAINT "sales_id_customer_fkey";

-- DropIndex
DROP INDEX "sales_document_number_key";

-- AlterTable
ALTER TABLE "sales" DROP COLUMN "created_at",
DROP COLUMN "document_number",
ADD COLUMN     "customer_name" TEXT NOT NULL,
ADD COLUMN     "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "id_company" INTEGER NOT NULL,
ADD COLUMN     "id_user" INTEGER NOT NULL,
ADD COLUMN     "request_id" TEXT NOT NULL,
ADD COLUMN     "sale_code" TEXT NOT NULL,
ADD COLUMN     "sale_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "subtotal" DECIMAL(14,2) NOT NULL,
ADD COLUMN     "tax" DECIMAL(14,2) NOT NULL,
ADD COLUMN     "void_reason" TEXT,
ADD COLUMN     "voided_at" TIMESTAMP(3),
ADD COLUMN     "voided_by" INTEGER,
ALTER COLUMN "id_customer" DROP NOT NULL,
ALTER COLUMN "total" DROP DEFAULT,
ALTER COLUMN "total" SET DATA TYPE DECIMAL(14,2);

-- DropTable
DROP TABLE "sale_items";

-- CreateTable
CREATE TABLE "sale_details" (
    "id_sale_detail" SERIAL NOT NULL,
    "id_sale" INTEGER NOT NULL,
    "id_product" INTEGER NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "id_discount_campaign" INTEGER,
    "discount_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "tax_amount" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "unit_cost" DECIMAL(14,4) NOT NULL DEFAULT 0,

    CONSTRAINT "sale_details_pkey" PRIMARY KEY ("id_sale_detail")
);

-- CreateTable
CREATE TABLE "sale_payments" (
    "id_sale_payment" SERIAL NOT NULL,
    "id_sale" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "received_amount" DECIMAL(14,2),
    "change_amount" DECIMAL(14,2),
    "reference" TEXT,
    "card_brand" TEXT,
    "card_last4" TEXT,
    "authorization_code" TEXT,
    "status" TEXT NOT NULL DEFAULT 'APPROVED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_payments_pkey" PRIMARY KEY ("id_sale_payment")
);

-- CreateTable
CREATE TABLE "product_prices" (
    "id_product_price" SERIAL NOT NULL,
    "id_company" INTEGER NOT NULL,
    "id_product" INTEGER NOT NULL,
    "cost_base" DECIMAL(14,4) NOT NULL,
    "profit_percent" DECIMAL(7,2) NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "valid_from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valid_to" TIMESTAMP(3),
    "id_user" INTEGER NOT NULL,

    CONSTRAINT "product_prices_pkey" PRIMARY KEY ("id_product_price")
);

-- CreateTable
CREATE TABLE "discount_campaigns" (
    "id_discount_campaign" SERIAL NOT NULL,
    "id_company" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "discount_percent" DECIMAL(5,2) NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "scope" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "id_user" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discount_campaigns_pkey" PRIMARY KEY ("id_discount_campaign")
);

-- CreateTable
CREATE TABLE "discount_campaign_items" (
    "id_campaign_item" SERIAL NOT NULL,
    "id_discount_campaign" INTEGER NOT NULL,
    "id_category" INTEGER,
    "id_product" INTEGER,

    CONSTRAINT "discount_campaign_items_pkey" PRIMARY KEY ("id_campaign_item")
);

-- CreateIndex
CREATE INDEX "sale_details_id_product_idx" ON "sale_details"("id_product");

-- CreateIndex
CREATE INDEX "sale_details_id_discount_campaign_idx" ON "sale_details"("id_discount_campaign");

-- CreateIndex
CREATE UNIQUE INDEX "sale_details_id_sale_id_product_key" ON "sale_details"("id_sale", "id_product");

-- CreateIndex
CREATE INDEX "sale_payments_id_sale_idx" ON "sale_payments"("id_sale");

-- CreateIndex
CREATE INDEX "product_prices_id_company_id_product_valid_to_idx" ON "product_prices"("id_company", "id_product", "valid_to");

-- CreateIndex
CREATE INDEX "product_prices_id_product_idx" ON "product_prices"("id_product");

-- CreateIndex
CREATE INDEX "discount_campaigns_id_company_is_active_starts_at_ends_at_idx" ON "discount_campaigns"("id_company", "is_active", "starts_at", "ends_at");

-- CreateIndex
CREATE INDEX "discount_campaign_items_id_discount_campaign_idx" ON "discount_campaign_items"("id_discount_campaign");

-- CreateIndex
CREATE INDEX "discount_campaign_items_id_category_idx" ON "discount_campaign_items"("id_category");

-- CreateIndex
CREATE INDEX "discount_campaign_items_id_product_idx" ON "discount_campaign_items"("id_product");

-- CreateIndex
CREATE INDEX "sales_id_company_sale_date_idx" ON "sales"("id_company", "sale_date");

-- CreateIndex
CREATE UNIQUE INDEX "sales_id_company_sale_code_key" ON "sales"("id_company", "sale_code");

-- CreateIndex
CREATE UNIQUE INDEX "sales_id_company_request_id_key" ON "sales"("id_company", "request_id");

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_id_company_fkey" FOREIGN KEY ("id_company") REFERENCES "companies"("id_company") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_id_customer_fkey" FOREIGN KEY ("id_customer") REFERENCES "customers"("id_customer") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_details" ADD CONSTRAINT "sale_details_id_sale_fkey" FOREIGN KEY ("id_sale") REFERENCES "sales"("id_sale") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_details" ADD CONSTRAINT "sale_details_id_product_fkey" FOREIGN KEY ("id_product") REFERENCES "products"("id_product") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_details" ADD CONSTRAINT "sale_details_id_discount_campaign_fkey" FOREIGN KEY ("id_discount_campaign") REFERENCES "discount_campaigns"("id_discount_campaign") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_id_sale_fkey" FOREIGN KEY ("id_sale") REFERENCES "sales"("id_sale") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_id_company_fkey" FOREIGN KEY ("id_company") REFERENCES "companies"("id_company") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_id_product_fkey" FOREIGN KEY ("id_product") REFERENCES "products"("id_product") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discount_campaigns" ADD CONSTRAINT "discount_campaigns_id_company_fkey" FOREIGN KEY ("id_company") REFERENCES "companies"("id_company") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discount_campaign_items" ADD CONSTRAINT "discount_campaign_items_id_discount_campaign_fkey" FOREIGN KEY ("id_discount_campaign") REFERENCES "discount_campaigns"("id_discount_campaign") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discount_campaign_items" ADD CONSTRAINT "discount_campaign_items_id_category_fkey" FOREIGN KEY ("id_category") REFERENCES "categories"("id_category") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discount_campaign_items" ADD CONSTRAINT "discount_campaign_items_id_product_fkey" FOREIGN KEY ("id_product") REFERENCES "products"("id_product") ON DELETE SET NULL ON UPDATE CASCADE;
