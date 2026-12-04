import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { InventoryModule } from '../inventory/inventory.module';
import { DteService } from './dte/dte.service';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';

@Module({ imports: [AuditModule, InventoryModule], controllers: [SalesController], providers: [SalesService, DteService] })
export class SalesModule {}
