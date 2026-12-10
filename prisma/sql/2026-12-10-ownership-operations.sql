-- AlterTable
ALTER TABLE "Asset" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "BoardingAttendance" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "CateringMenu" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "ClinicInventory" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "ClinicVisit" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "DigitalResource" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "EmergencyContact" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Facility" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "FoodInventory" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "FuelRecord" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "GoodsReceivedNote" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Hostel" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "HostelAllocation" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "HostelRoom" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Inspection" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "KitchenTask" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "LibraryBook" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "LibraryCirculation" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "LibraryMember" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "MaintenanceRecord" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "MealAttendance" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "MedicalRecord" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "PurchaseRequest" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "StockIssue" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "TransportAssignment" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "TransportRoute" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Trip" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "WorkOrder" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- CreateTable
CREATE TABLE "ResourceBooking" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "facilityId" TEXT,
    "assetId" TEXT,
    "title" TEXT NOT NULL,
    "bookedFor" TEXT,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CONFIRMED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "department" "Department",

    CONSTRAINT "ResourceBooking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ResourceBooking_tenantId_startTime_idx" ON "ResourceBooking"("tenantId", "startTime");

-- AddForeignKey
ALTER TABLE "ResourceBooking" ADD CONSTRAINT "ResourceBooking_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceBooking" ADD CONSTRAINT "ResourceBooking_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

