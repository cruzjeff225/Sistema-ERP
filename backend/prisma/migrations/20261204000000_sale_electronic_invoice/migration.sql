ALTER TABLE "companies" ADD COLUMN "activity_code" TEXT;

CREATE TABLE "sale_documents" (
    "id_sale_document" SERIAL NOT NULL,
    "id_sale" INTEGER NOT NULL,
    "id_company" INTEGER NOT NULL,
    "id_branch" INTEGER NOT NULL,
    "generation_code" TEXT NOT NULL,
    "control_number" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sale_documents_pkey" PRIMARY KEY ("id_sale_document")
);

CREATE UNIQUE INDEX "sale_documents_id_sale_key" ON "sale_documents"("id_sale");
CREATE UNIQUE INDEX "sale_documents_generation_code_key" ON "sale_documents"("generation_code");
CREATE UNIQUE INDEX "sale_documents_id_company_control_number_key" ON "sale_documents"("id_company", "control_number");

ALTER TABLE "sale_documents" ADD CONSTRAINT "sale_documents_id_sale_fkey" FOREIGN KEY ("id_sale") REFERENCES "sales"("id_sale") ON DELETE RESTRICT ON UPDATE CASCADE;
