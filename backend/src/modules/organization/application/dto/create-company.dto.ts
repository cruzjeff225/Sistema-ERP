import { Transform } from "class-transformer";
import { IsEmail, IsInt, IsNotEmpty, IsOptional, IsString, IsUrl, Matches, MaxLength } from "class-validator";

export class CreateCompanyDto {
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  name: string;

  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  commercialName: string;

  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  nit: string;

  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  nrc: string;

  @IsOptional()
  @Matches(/^(\d{5,6})?$/, { message: "El codigo de actividad economica debe tener 5 o 6 digitos" })
  activityCode?: string;

  @IsOptional()
  @IsString()
  commercialLine1?: string;

  @IsOptional()
  @IsString()
  commercialLine2?: string;

  @IsOptional()
  @IsString()
  commercialLine3?: string;

  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  address: string;

  @IsInt()
  departmentId: number;

  @IsInt()
  municipalityId: number;

  @IsInt()
  districtId: number;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsUrl({ require_protocol: false })
  webSite?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2800000)
  @Matches(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, {
    message: "El logo debe ser una imagen PNG, JPEG o WEBP valida",
  })
  logo?: string;
}
