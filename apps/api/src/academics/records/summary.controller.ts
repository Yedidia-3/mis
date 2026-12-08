import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { Response } from 'express';
import { CurrentUser } from '../../auth/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/roles.decorator';
import { User } from '../../entities/user.entity';
import { RULES } from '../assessments/dto/input-rules';
import { MBAZA_TOPICS } from './mbaza-guard';
import { SummaryExportService } from './summary-export.service';
import { SummaryService } from './summary.service';

class SummaryTermQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(RULES.ID_MAX)
  term_id?: number;
}

class CompareQuery extends SummaryTermQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(RULES.ID_MAX)
  class_id?: number;
}

class InsightQuery extends CompareQuery {
  @IsOptional()
  @IsString()
  @IsIn(['all', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6'])
  level?: string;
}

class SummaryExportQuery extends SummaryTermQuery {
  @IsString()
  @IsIn(['pdf', 'xlsx'])
  format: 'pdf' | 'xlsx';
}

class AskSummaryDto {
  @IsOptional()
  @IsString()
  @MaxLength(60000)
  question?: string;

  @IsOptional()
  @IsString()
  @IsIn([...MBAZA_TOPICS])
  topic?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(RULES.ID_MAX)
  term_id?: number;
}

@Controller('api/v1/academics/summaries')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SummaryController {
  constructor(
    private summaries: SummaryService,
    private exports: SummaryExportService,
  ) {}

  @Get('school')
  @Roles('dean', 'principal', 'super_admin')
  school(@CurrentUser() user: User, @Query() query: SummaryTermQuery) {
    return this.summaries.school(user, query.term_id);
  }

  @Get('school/export')
  @Roles('dean', 'principal', 'super_admin')
  async schoolExport(
    @CurrentUser() user: User,
    @Query() query: SummaryExportQuery,
    @Res() res: Response,
  ) {
    const data = await this.summaries.school(user, query.term_id);
    const term = data.term?.name ? String(data.term.name).replace(/\s+/g, '-') : 'mid-term';
    const year = data.academic_year?.name ? String(data.academic_year.name).replace(/\s+/g, '-') : 'year';
    const filename = `Jericho-analytics-${year}-${term}`;
    await this.sendExport(res, query.format, filename, () =>
      query.format === 'pdf' ? this.exports.schoolPdf(data) : this.exports.schoolXlsx(data),
    );
  }

  @Get('mine')
  @Roles('teacher', 'dean', 'principal', 'super_admin')
  mine(@CurrentUser() user: User, @Query() query: SummaryTermQuery) {
    return this.summaries.mine(user, query.term_id);
  }

  @Get('mine/export')
  @Roles('teacher', 'dean', 'principal', 'super_admin')
  async mineExport(
    @CurrentUser() user: User,
    @Query() query: SummaryExportQuery,
    @Res() res: Response,
  ) {
    const data = await this.summaries.mine(user, query.term_id);
    const term = data.term?.name ? String(data.term.name).replace(/\s+/g, '-') : 'mid-term';
    const filename = `Jericho-my-analytics-${term}`;
    await this.sendExport(res, query.format, filename, () =>
      query.format === 'pdf' ? this.exports.minePdf(data) : this.exports.mineXlsx(data),
    );
  }

  @Get('compare')
  @Roles('teacher', 'dean', 'principal', 'super_admin')
  compare(@CurrentUser() user: User, @Query() query: CompareQuery) {
    return this.summaries.compare(user, query.term_id, query.class_id);
  }

  @Get('insights')
  @Roles('teacher', 'dean', 'principal', 'super_admin')
  insights(@CurrentUser() user: User, @Query() query: InsightQuery) {
    return this.summaries.insights(user, query.term_id, query.level, query.class_id);
  }

  @Get('classes/:classId')
  @Roles('teacher', 'dean', 'principal', 'super_admin')
  classSummary(
    @CurrentUser() user: User,
    @Param('classId', ParseIntPipe) classId: number,
    @Query() query: SummaryTermQuery,
  ) {
    return this.summaries.classSummary(user, classId, query.term_id);
  }

  @Post('ask')
  @Roles('teacher', 'dean', 'principal', 'super_admin')
  ask(@CurrentUser() user: User, @Body() dto: AskSummaryDto) {
    return this.summaries.ask(user, dto.question, dto.term_id, dto.topic);
  }

  private async sendExport(
    res: Response,
    format: 'pdf' | 'xlsx',
    filename: string,
    build: () => Promise<Buffer>,
  ) {
    if (format !== 'pdf' && format !== 'xlsx') {
      throw new BadRequestException('format must be pdf or xlsx');
    }
    const buffer = await build();
    if (format === 'pdf') {
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}.pdf"`,
      });
    } else {
      res.set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}.xlsx"`,
      });
    }
    res.send(buffer);
  }
}
