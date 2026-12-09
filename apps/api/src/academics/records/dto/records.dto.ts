import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional,
  Length, Matches, Max, Min, ValidateIf, ValidateNested,
} from 'class-validator';
import { ReportKind } from '../../../entities/report-card.entity';
import { NormaliseText, NUMBER_OPTS, RULES } from '../../assessments/dto/input-rules';
import { SchoolBand } from '../school-band';

const TERM_MESSAGE = { message: 'Choose a term for this report' };
const KIND_MESSAGE = { message: 'Choose the nursery bulletin, the mid-term, the end of term, or the annual report' };

const BANDS: SchoolBand[] = ['nursery', 'lower_primary', 'upper_primary'];

export class BandQueryDto {
  @IsOptional()
  @IsIn(BANDS)
  band?: SchoolBand;
}

/** Class list may omit the term so the page can load the year's terms first. */
export class ReportListQueryDto {
  @IsIn(['mid_term', 'nursery', 'end_of_term', 'end_of_year'], KIND_MESSAGE)
  kind: ReportKind;

  @IsOptional()
  @Type(() => Number)
  @IsInt(TERM_MESSAGE)
  @Min(1, TERM_MESSAGE)
  @Max(RULES.ID_MAX, TERM_MESSAGE)
  term_id?: number;
}

/** The annual report covers the year. Nursery, mid-term and end of term are one term. */
export class ReportQueryDto {
  @IsIn(['mid_term', 'nursery', 'end_of_term', 'end_of_year'], KIND_MESSAGE)
  kind: ReportKind;

  @ValidateIf((o) => o.kind === 'mid_term' || o.kind === 'end_of_term' || o.kind === 'nursery')
  @Type(() => Number)
  @IsInt(TERM_MESSAGE)
  @Min(1, TERM_MESSAGE)
  @Max(RULES.ID_MAX, TERM_MESSAGE)
  term_id?: number;
}

export class GeneratePromotionDto {
  @IsInt()
  @Min(1)
  @Max(RULES.ID_MAX)
  p_level_id: number;

  @IsIn(['mid_term', 'end_of_term', 'end_of_year'], { message: 'Choose the mid-term, the end of term, or the annual report' })
  kind: ReportKind;

  @ValidateIf((o) => o.kind === 'mid_term' || o.kind === 'end_of_term')
  @IsInt(TERM_MESSAGE)
  @Min(1, TERM_MESSAGE)
  @Max(RULES.ID_MAX, TERM_MESSAGE)
  term_id?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(RULES.ROSTER_MAX)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(RULES.ID_MAX, { each: true })
  student_ids?: number[];

  @IsBoolean()
  confirm_incomplete: boolean;
}

export class GenerateReportsDto {
  @IsInt()
  @Min(1)
  @Max(RULES.ID_MAX)
  class_id: number;

  @IsIn(['mid_term', 'nursery', 'end_of_term', 'end_of_year'], KIND_MESSAGE)
  kind: ReportKind;

  @ValidateIf((o) => o.kind === 'mid_term' || o.kind === 'end_of_term' || o.kind === 'nursery')
  @IsInt(TERM_MESSAGE)
  @Min(1, TERM_MESSAGE)
  @Max(RULES.ID_MAX, TERM_MESSAGE)
  term_id?: number;

  // Omitted means the whole class.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(RULES.ROSTER_MAX)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(RULES.ID_MAX, { each: true })
  student_ids?: number[];

  // The dean has seen the flagged cells and wants to print anyway.
  @IsBoolean()
  confirm_incomplete: boolean;
}

export class SubjectReportSettingDto {
  @IsInt()
  @Min(1)
  @Max(RULES.ID_MAX)
  id: number;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber(NUMBER_OPTS)
  @Min(RULES.REPORT_MAX_MIN)
  @Max(RULES.REPORT_MAX_MAX)
  report_max?: number | null;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : value))
  @NormaliseText()
  @ValidateIf((_, v) => v !== null)
  @Length(1, RULES.GROUP_MAX)
  @Matches(RULES.GROUP_PATTERN, {
    message: 'Group may contain only letters, spaces and . \' - &, starting with a letter',
  })
  report_group?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  display_order?: number;
}

export class SaveSubjectReportSettingsDto {
  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => SubjectReportSettingDto)
  subjects: SubjectReportSettingDto[];
}
