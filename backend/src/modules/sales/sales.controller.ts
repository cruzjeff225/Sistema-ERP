import { Body, Controller, Get, Headers, Param, ParseIntPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CompanyScopeService } from '../../common/services/company-scope.service';
import { AuthenticatedUser, CurrentUser } from '../auth/presentation/decorators/current-user.decorator';
import { DteService } from './dte/dte.service';
import { AssignPriceDto, CampaignDto, CampaignStatusDto, CreateSaleDto, PriceQueryDto, SaleQueryDto, SellableQueryDto, VoidSaleDto } from './sales.dto';
import { SalesService } from './sales.service';

@Controller('sales')
export class SalesController {
  constructor(private readonly service: SalesService, private readonly scope: CompanyScopeService, private readonly dte: DteService) {}

  // Las rutas fijas van antes de ':id'.
  @Get('catalogs') @RequirePermissions('sales.view')
  async catalogs(@CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) { return { data: await this.service.catalogs(await this.scope.resolve(user, header)) }; }
  @Get('sellable') @RequirePermissions('sales.create')
  async sellable(@Query() q: SellableQueryDto, @CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) { return { data: await this.service.sellable(await this.scope.resolve(user, header), q) }; }

  @Get('prices') @RequirePermissions('sales.prices.view')
  async prices(@Query() q: PriceQueryDto, @CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) { return { data: await this.service.prices(await this.scope.resolve(user, header), q) }; }
  @Get('prices/:productId/history') @RequirePermissions('sales.prices.view')
  async history(@Param('productId', ParseIntPipe) productId: number, @CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) { return { data: await this.service.priceHistory(await this.scope.resolve(user, header), productId) }; }
  @Post('prices') @RequirePermissions('sales.prices.assign')
  async assign(@Body() dto: AssignPriceDto, @CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) { return { data: await this.service.assignPrice(await this.scope.resolve(user, header), user.sub, dto) }; }

  @Get('campaigns') @RequirePermissions('sales.campaigns.manage')
  async campaigns(@CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) { return { data: await this.service.campaigns(await this.scope.resolve(user, header)) }; }
  @Post('campaigns') @RequirePermissions('sales.campaigns.manage')
  async createCampaign(@Body() dto: CampaignDto, @CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) { return { data: await this.service.createCampaign(await this.scope.resolve(user, header), user.sub, dto) }; }
  @Patch('campaigns/:id/status') @RequirePermissions('sales.campaigns.manage')
  async campaignStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: CampaignStatusDto, @CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) { return { data: await this.service.setCampaignStatus(await this.scope.resolve(user, header), user.sub, id, dto.isActive) }; }

  @Get() @RequirePermissions('sales.view')
  async list(@Query() q: SaleQueryDto, @CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) { return { data: await this.service.sales(await this.scope.resolve(user, header), q) }; }
  @Post() @RequirePermissions('sales.create')
  async create(@Body() dto: CreateSaleDto, @CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) { return { data: await this.service.create(await this.scope.resolve(user, header), user.sub, dto) }; }
  @Get(':id') @RequirePermissions('sales.view')
  async detail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) { return { data: await this.service.sale(await this.scope.resolve(user, header), id) }; }
  @Get(':id/dte/json') @RequirePermissions('sales.view')
  async dteJson(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) {
    const file = await this.dte.json(await this.scope.resolve(user, header), id);
    return new StreamableFile(file.content, { type: 'application/json', disposition: `attachment; filename="${file.filename}"` });
  }
  @Get(':id/dte/pdf') @RequirePermissions('sales.view')
  async dtePdf(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) {
    const file = await this.dte.pdf(await this.scope.resolve(user, header), id);
    return new StreamableFile(file.content, { type: 'application/pdf', disposition: `attachment; filename="${file.filename}"` });
  }
  @Post(':id/void') @RequirePermissions('sales.void')
  async void(@Param('id', ParseIntPipe) id: number, @Body() dto: VoidSaleDto, @CurrentUser() user: AuthenticatedUser, @Headers('x-company-id') header?: string) { return { data: await this.service.voidSale(await this.scope.resolve(user, header), user.sub, id, dto) }; }
}
