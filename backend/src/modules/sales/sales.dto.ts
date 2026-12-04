import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

const trim = Transform(({ value }) => typeof value === 'string' ? value.trim() : value);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class SellableQueryDto {
  @Type(() => Number) @IsInt() @Min(1) branchId!: number;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
}

export class PriceQueryDto {
  @Type(() => Number) @IsInt() @Min(1) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsIn(['all', 'unpriced', 'cost_changed']) filter: 'all' | 'unpriced' | 'cost_changed' = 'all';
}

export class AssignPriceDto {
  @IsInt() @Min(1) productId!: number;
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El porcentaje de ganancia admite hasta 2 decimales' }) @Min(0, { message: 'El porcentaje de ganancia no puede ser negativo' }) @Max(10000) profitPercent!: number;
}

export class CampaignDto {
  @trim @IsString() @MinLength(3) @MaxLength(80) name!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01, { message: 'El descuento debe ser mayor que cero' }) @Max(99, { message: 'El descuento no puede pasar de 99 %' }) percent!: number;
  @Matches(DAY) @IsDateString({ strict: true }) startsOn!: string;
  @Matches(DAY) @IsDateString({ strict: true }) endsOn!: string;
  @IsIn(['ALL', 'CATEGORY', 'PRODUCTS']) scope!: 'ALL' | 'CATEGORY' | 'PRODUCTS';
  @IsOptional() @IsArray() @ArrayMaxSize(500) @ArrayUnique() @IsInt({ each: true }) @Min(1, { each: true }) categoryIds?: number[];
  @IsOptional() @IsArray() @ArrayMaxSize(500) @ArrayUnique() @IsInt({ each: true }) @Min(1, { each: true }) productIds?: number[];
  /** El administrador confirma que acepta dejar productos bajo el costo. */
  @IsOptional() @IsBoolean() confirmBelowCost?: boolean;
}

export class CampaignStatusDto {
  @IsBoolean() isActive!: boolean;
}

export class SaleLineDto {
  @IsInt() @Min(1) productId!: number;
  @IsInt({ message: 'La cantidad de productos debe ser un número entero' }) @Min(1) @Max(1000000) quantity!: number;
}

export class SalePaymentDto {
  @IsIn(['CASH', 'CARD', 'TRANSFER']) method!: 'CASH' | 'CARD' | 'TRANSFER';
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9999999999) receivedAmount?: number;
  @IsOptional() @trim @IsString() @MaxLength(60) reference?: string;
  @IsOptional() @trim @IsString() @MaxLength(30) cardBrand?: string;
  @IsOptional() @Matches(/^\d{4}$/, { message: 'Indique solo los últimos 4 dígitos de la tarjeta' }) cardLast4?: string;
}

export class CreateSaleDto {
  /** Referencia única de la operación: repetirla no duplica la venta ni la salida de inventario. */
  @IsUUID() requestId!: string;
  @IsInt() @Min(1) branchId!: number;
  @IsOptional() @IsInt() @Min(1) customerId?: number;
  @IsOptional() @trim @IsString() @MaxLength(150) customerName?: string;
  @IsArray() @ArrayMinSize(1, { message: 'Agregue al menos un producto' }) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => SaleLineDto) lines!: SaleLineDto[];
  @ValidateNested() @Type(() => SalePaymentDto) payment!: SalePaymentDto;
  /** Total que vio el vendedor; si los precios cambiaron mientras tanto, la venta no se registra. */
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) expectedTotal!: number;
}

export class SaleQueryDto {
  @Type(() => Number) @IsInt() @Min(1) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) branchId?: number;
  @IsOptional() @IsIn(['COMPLETED', 'VOIDED']) status?: string;
  @IsOptional() @Matches(DAY) @IsDateString({ strict: true }) dateFrom?: string;
  @IsOptional() @Matches(DAY) @IsDateString({ strict: true }) dateTo?: string;
}

export class VoidSaleDto {
  @trim @IsString() @MinLength(5, { message: 'Explique el motivo de la anulación' }) @MaxLength(400) reason!: string;
}
