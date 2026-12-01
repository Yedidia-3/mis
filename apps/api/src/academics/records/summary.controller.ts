import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { CurrentUser } from '../../auth/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/roles.decorator';
import { User } from '../../entities/user.entity';
import { RULES } from '../assessments/dto/input-rules';
import { SummaryService } from './summary.service';

class SummaryTermQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(RULES.ID_MAX)
  term_id?: number;
}

class AskSummaryDto {
  @IsString()
  @Length(3, 400)
  question: string;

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
  constructor(private summaries: SummaryService) {}

  @Get('school')
  @Roles('dean', 'principal', 'super_admin')
  school(@CurrentUser() user: User, @Query() query: SummaryTermQuery) {
    return this.summaries.school(user, query.term_id);
  }

  @Get('mine')
  @Roles('teacher', 'dean', 'principal', 'super_admin')
  mine(@CurrentUser() user: User, @Query() query: SummaryTermQuery) {
    return this.summaries.mine(user, query.term_id);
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
    return this.summaries.ask(user, dto.question, dto.term_id);
  }
}
