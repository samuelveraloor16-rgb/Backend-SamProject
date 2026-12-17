import { IsString, Length, Matches } from 'class-validator';

export class ConfirmarVerificacionCorreoDto {
  @IsString()
  @Length(64, 64)
  @Matches(/^[0-9a-f]{64}$/)
  token!: string;
}
