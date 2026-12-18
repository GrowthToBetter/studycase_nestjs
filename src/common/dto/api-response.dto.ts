import { ApiProperty } from '@nestjs/swagger';

export interface PagingMeta {
  page: number;
  size: number;
  total_page: number;
  total_items: number;
}

export class ErrorResponseDto {
  @ApiProperty({ example: 400 })
  status: number;

  @ApiProperty({ type: Object, example: null, nullable: true })
  data: null;

  @ApiProperty({ example: 'Bad request' })
  message: string;
}

export function ok<T>(data: T, message: string, status = 200) {
  return { status, data, message };
}

export function okPaginated<T>(
  data: T[],
  paging: PagingMeta,
  message: string,
  status = 200,
) {
  return { status, data, paging, message };
}
