// Generated from supabase/schema_snapshot.json
// TODO: regenerate via `pnpm db:types` once Supabase CLI access is configured.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Fk<
  FkName extends string,
  Cols extends string[],
  Ref extends string,
  RefCols extends string[] = ['id'],
> = {
  foreignKeyName: FkName;
  columns: Cols;
  isOneToOne: false;
  referencedRelation: Ref;
  referencedColumns: RefCols;
};

type TableDef<
  Row extends Record<string, unknown>,
  Rels extends {
    foreignKeyName: string;
    columns: string[];
    isOneToOne: boolean;
    referencedRelation: string;
    referencedColumns: string[];
  }[] = [],
  Insert extends Record<string, unknown> = Partial<Row>,
  Update extends Record<string, unknown> = Partial<Row>,
> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: Rels;
};

export interface Database {
  public: {
    Tables: {
      academic_years: TableDef<
        {
          id: string;
          institution_id: string;
          name: string;
          start_date: string;
          end_date: string;
          is_current: boolean;
          is_archived: boolean;
          created_at: string;
        }
      >;
      admissions: TableDef<
        {
          id: string;
          institution_id: string;
          applicant_name: string;
          applying_class_id: string;
          preferred_section: string;
          guardian_name: string;
          guardian_phone: string;
          email: string;
          previous_school: string;
          date_of_birth: string;
          gender: string;
          address: string;
          status: string;
          notes: string;
          created_at: string;
        },
        [
          Fk<'admissions_applying_class_id_fkey', ['applying_class_id'], 'classes'>,
        ]
      >;
      assignments: TableDef<
        {
          id: string;
          institution_id: string;
          title: string;
          class_id: string;
          section_id: string | null;
          subject_name: string;
          teacher_name: string;
          due_date: string;
          description: string;
          status: string;
          created_at: string;
        },
        [
          Fk<'assignments_class_id_fkey', ['class_id'], 'classes'>,
          Fk<'assignments_section_id_fkey', ['section_id'], 'sections'>,
        ]
      >;
      attendance: TableDef<
        {
          id: string;
          institution_id: string;
          attendance_date: string;
          target_type: string;
          student_id: string | null;
          teacher_id: string | null;
          staff_id: string | null;
          class_id: string | null;
          section_id: string | null;
          status: string;
          check_in_at: string | null;
          check_out_at: string | null;
          source: string;
          remarks: string;
          marked_by: string | null;
          created_at: string;
        },
        [
          Fk<'attendance_student_id_fkey', ['student_id'], 'students'>,
          Fk<'attendance_teacher_id_fkey', ['teacher_id'], 'teachers'>,
          Fk<'attendance_staff_id_fkey', ['staff_id'], 'staff'>,
          Fk<'attendance_class_id_fkey', ['class_id'], 'classes'>,
          Fk<'attendance_section_id_fkey', ['section_id'], 'sections'>,
        ]
      >;
      audit_logs: TableDef<
        {
          id: string;
          institution_id: string | null;
          actor_user_id: string | null;
          actor_role: string;
          is_super_admin_support_access: boolean;
          action: string;
          target_table: string;
          target_id: string;
          metadata: Json;
          created_at: string;
        }
      >;
      certificates: TableDef<
        {
          id: string;
          institution_id: string;
          student_id: string;
          certificate_type: string;
          serial_no: string;
          issued_date: string;
          payload: Json;
          issued_by: string | null;
          created_at: string;
        },
        [
          Fk<'certificates_student_id_fkey', ['student_id'], 'students'>,
        ]
      >;
      classes: TableDef<
        {
          id: string;
          institution_id: string;
          academic_year_id: string | null;
          name: string;
          category: string;
          sort_order: number;
          monthly_fee: number;
          capacity: number;
          created_at: string;
        }
      >;
      communication_logs: TableDef<
        {
          id: string;
          institution_id: string;
          channel: string;
          recipient_type: string;
          recipient_id: string | null;
          recipient_phone: string;
          message: string;
          status: string;
          sent_by: string | null;
          sent_at: string;
        }
      >;
      exam_schedules: TableDef<
        {
          id: string;
          institution_id: string;
          examination_id: string;
          class_id: string;
          subject_name: string;
          exam_date: string;
          start_time: string;
          end_time: string;
          room: string;
          full_marks: number;
          pass_marks: number;
          created_at: string;
        },
        [
          Fk<'exam_schedules_examination_id_fkey', ['examination_id'], 'examinations'>,
          Fk<'exam_schedules_class_id_fkey', ['class_id'], 'classes'>,
        ]
      >;
      exam_subjects: TableDef<
        {
          id: string;
          institution_id: string;
          examination_id: string;
          subject_id: string;
          exam_date: string | null;
          full_marks: number;
          pass_marks: number;
          practical_full_marks: number;
        },
        [
          Fk<'exam_subjects_examination_id_fkey', ['examination_id'], 'examinations'>,
          Fk<'exam_subjects_subject_id_fkey', ['subject_id'], 'subjects'>,
        ]
      >;
      examinations: TableDef<
        {
          id: string;
          institution_id: string;
          academic_year_id: string | null;
          class_id: string;
          grading_scale_id: string | null;
          name: string;
          exam_type: string;
          start_date: string | null;
          end_date: string | null;
          is_published: boolean;
          published_at: string | null;
          created_at: string;
        },
        [
          Fk<'examinations_class_id_fkey', ['class_id'], 'classes'>,
          Fk<'examinations_academic_year_id_fkey', ['academic_year_id'], 'academic_years'>,
          Fk<'examinations_grading_scale_id_fkey', ['grading_scale_id'], 'grading_scales'>,
        ]
      >;
      expenses: TableDef<
        {
          id: string;
          institution_id: string;
          title: string;
          category: string;
          amount: number;
          paid_to: string;
          method: string;
          notes: string;
          expense_date: string;
          recorded_by: string | null;
          created_at: string;
        }
      >;
      fee_records: TableDef<
        {
          id: string;
          institution_id: string;
          student_id: string;
          title: string;
          category: string;
          billing_month: string;
          amount: number;
          paid_amount: number;
          status: string;
          due_date: string | null;
          receipt_no: string;
          payment_method: string;
          collected_by: string | null;
          paid_at: string | null;
          created_at: string;
        },
        [
          Fk<'fee_records_student_id_fkey', ['student_id'], 'students'>,
        ]
      >;
      grading_scales: TableDef<
        {
          id: string;
          institution_id: string;
          name: string;
          is_default: boolean;
          rules: Json;
          created_at: string;
        }
      >;
      guardians: TableDef<
        {
          id: string;
          institution_id: string;
          user_id: string | null;
          full_name: string;
          relation: string;
          phone: string;
          email: string;
          address: string;
          created_at: string;
        }
      >;
      institution_counters: TableDef<
        {
          institution_id: string;
          kind: string;
          year: number;
          last_value: number;
        }
      >;
      institution_members: TableDef<
        {
          id: string;
          institution_id: string;
          user_id: string;
          role: string;
          permissions: Json;
          is_active: boolean;
          invited_by: string | null;
          created_at: string;
          updated_at: string;
        },
        [
          Fk<'institution_members_institution_id_fkey', ['institution_id'], 'institutions'>,
          Fk<'institution_members_user_id_fkey', ['user_id'], 'profiles'>,
        ]
      >;
      institution_settings: TableDef<
        {
          institution_id: string;
          enabled_modules: Json;
          marksheet_config: Json;
          certificate_templates: Json;
          communication_config: Json;
          updated_at: string;
          academic_groups: Json;
        }
      >;
      institutions: TableDef<
        {
          id: string;
          slug: string;
          code: string;
          name: string;
          institution_type: string;
          eiin: string;
          contact_person: string;
          phone: string;
          email: string;
          address: string;
          website: string;
          logo_path: string;
          desired_plan_code: string;
          status: string;
          approved_by: string | null;
          approved_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          short_name: string;
          tagline: string;
          established_year: string;
          current_session: string;
          hero_title: string;
          hero_subtitle: string;
          principal_name: string;
          principal_message: string;
          admission_open: boolean;
          theme_color: string;
        }
      >;
      marks: TableDef<
        {
          id: string;
          institution_id: string;
          examination_id: string;
          exam_subject_id: string;
          student_id: string;
          marks_obtained: number;
          practical_marks: number;
          total_marks: number | null;
          grade: string;
          gpa: number;
          status: string;
          entered_by: string | null;
          edited_by: string | null;
          approved_by: string | null;
          entered_at: string;
          approved_at: string | null;
          updated_at: string;
        },
        [
          Fk<'marks_examination_id_fkey', ['examination_id'], 'examinations'>,
          Fk<'marks_exam_subject_id_fkey', ['exam_subject_id'], 'exam_subjects'>,
          Fk<'marks_student_id_fkey', ['student_id'], 'students'>,
        ]
      >;
      notices: TableDef<
        {
          id: string;
          institution_id: string;
          title: string;
          content: string;
          category: string;
          is_published: boolean;
          published_by: string | null;
          published_at: string;
          created_at: string;
        }
      >;
      payments: TableDef<
        {
          id: string;
          institution_id: string;
          subscription_id: string | null;
          plan_id: string;
          amount_bdt: number;
          method: string;
          transaction_ref: string;
          sender_number: string;
          receipt_path: string;
          status: string;
          submitted_by: string | null;
          verified_by: string | null;
          verified_at: string | null;
          notes: string;
          created_at: string;
          updated_at: string;
        },
        [
          Fk<'payments_institution_id_fkey', ['institution_id'], 'institutions'>,
          Fk<'payments_plan_id_fkey', ['plan_id'], 'subscription_plans'>,
        ]
      >;
      platform_admins: TableDef<
        {
          user_id: string;
          is_active: boolean;
          mfa_enforced: boolean;
          notes: string;
          granted_by: string | null;
          created_at: string;
          updated_at: string;
        }
      >;
      profiles: TableDef<
        {
          id: string;
          email: string | null;
          full_name: string | null;
          created_at: string;
          approval_status: string;
          approved_by: string | null;
          approved_at: string | null;
          updated_at: string;
          phone: string;
          avatar_url: string;
          is_active: boolean;
        }
      >;
      sections: TableDef<
        {
          id: string;
          institution_id: string;
          class_id: string;
          name: string;
          room_number: string;
          class_teacher_member_id: string | null;
          created_at: string;
        },
        [
          Fk<'sections_class_id_fkey', ['class_id'], 'classes'>,
          Fk<'sections_class_teacher_member_id_fkey', ['class_teacher_member_id'], 'institution_members'>,
        ]
      >;
      staff: TableDef<
        {
          id: string;
          institution_id: string;
          member_id: string | null;
          employee_code: string;
          full_name: string;
          job_title: string;
          department: string;
          phone: string;
          email: string;
          salary: number;
          shift: string;
          status: string;
          joined_at: string;
          created_at: string;
        }
      >;
      student_fee_payments: TableDef<
        {
          id: string;
          institution_id: string;
          receipt_no: string;
          student_id: string;
          fee_record_id: string | null;
          amount: number;
          method: string;
          collected_by_name: string;
          collected_by: string | null;
          notes: string;
          paid_at: string;
        },
        [
          Fk<'student_fee_payments_student_id_fkey', ['student_id'], 'students'>,
          Fk<'student_fee_payments_fee_record_id_fkey', ['fee_record_id'], 'fee_records'>,
        ]
      >;
      students: TableDef<
        {
          id: string;
          institution_id: string;
          student_code: string;
          admission_number: string;
          user_id: string | null;
          guardian_id: string | null;
          full_name: string;
          father_name: string;
          mother_name: string;
          date_of_birth: string | null;
          gender: string;
          class_id: string;
          section_id: string | null;
          academic_year_id: string | null;
          roll_number: string;
          academic_group: string;
          phone: string;
          guardian_phone: string;
          address: string;
          photo_path: string;
          admission_date: string;
          status: string;
          extra_fields: Json;
          created_at: string;
          updated_at: string;
        },
        [
          Fk<'students_institution_id_fkey', ['institution_id'], 'institutions'>,
          Fk<'students_class_id_fkey', ['class_id'], 'classes'>,
          Fk<'students_section_id_fkey', ['section_id'], 'sections'>,
          Fk<'students_guardian_id_fkey', ['guardian_id'], 'guardians'>,
          Fk<'students_academic_year_id_fkey', ['academic_year_id'], 'academic_years'>,
        ]
      >;
      subjects: TableDef<
        {
          id: string;
          institution_id: string;
          class_id: string;
          code: string;
          name: string;
          is_compulsory: boolean;
          max_marks: number;
          pass_marks: number;
          practical_marks: number;
          weightage: number;
          created_at: string;
        },
        [
          Fk<'subjects_class_id_fkey', ['class_id'], 'classes'>,
        ]
      >;
      subscription_plans: TableDef<
        {
          id: string;
          code: string;
          name: string;
          description: string;
          price_bdt: number;
          duration_days: number;
          student_limit: number;
          staff_limit: number;
          storage_limit_mb: number;
          enabled_modules: Json;
          is_active: boolean;
          sort_order: number;
          created_at: string;
          updated_at: string;
        }
      >;
      subscriptions: TableDef<
        {
          id: string;
          institution_id: string;
          plan_id: string;
          status: string;
          starts_at: string;
          expires_at: string;
          auto_renew: boolean;
          custom_limits: Json;
          created_at: string;
          updated_at: string;
        },
        [
          Fk<'subscriptions_institution_id_fkey', ['institution_id'], 'institutions'>,
          Fk<'subscriptions_plan_id_fkey', ['plan_id'], 'subscription_plans'>,
        ]
      >;
      support_tickets: TableDef<
        {
          id: string;
          institution_id: string;
          created_by: string | null;
          subject: string;
          description: string;
          priority: string;
          status: string;
          assigned_to: string | null;
          resolved_at: string | null;
          created_at: string;
          updated_at: string;
        }
      >;
      teacher_assignments: TableDef<
        {
          id: string;
          institution_id: string;
          teacher_id: string;
          class_id: string;
          section_id: string | null;
          subject_id: string;
          academic_year_id: string | null;
          created_at: string;
        },
        [
          Fk<'teacher_assignments_teacher_id_fkey', ['teacher_id'], 'teachers'>,
          Fk<'teacher_assignments_class_id_fkey', ['class_id'], 'classes'>,
          Fk<'teacher_assignments_section_id_fkey', ['section_id'], 'sections'>,
          Fk<'teacher_assignments_subject_id_fkey', ['subject_id'], 'subjects'>,
        ]
      >;
      teachers: TableDef<
        {
          id: string;
          institution_id: string;
          member_id: string | null;
          employee_code: string;
          full_name: string;
          designation: string;
          primary_subject: string;
          phone: string;
          email: string;
          qualification: string;
          salary: number;
          status: string;
          joined_at: string;
          created_at: string;
        }
      >;
      user_memberships: TableDef<
        {
          id: string;
          user_id: string;
          institution_id: string | null;
          role: string;
          is_active: boolean;
          created_at: string;
        }
      >;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      provision_institution_defaults: {
        Args: { p_institution_id: string };
        Returns: undefined;
      };
      get_public_school_landing: {
        Args: { p_slug: string };
        Returns: Json;
      };
      submit_public_admission: {
        Args: {
          p_slug: string;
          p_applicant_name: string;
          p_applying_class_id: string;
          p_preferred_section?: string;
          p_guardian_name?: string;
          p_guardian_phone?: string;
          p_email?: string;
          p_previous_school?: string;
          p_date_of_birth?: string;
          p_gender?: string;
          p_address?: string;
          p_notes?: string;
        };
        Returns: Json;
      };
      verify_admit_card: {
        Args: { p_slug: string; p_student_code: string; p_exam_id?: string | null };
        Returns: Json;
      };
      verify_fee_receipt: {
        Args: { p_slug: string; p_receipt_no: string };
        Returns: Json;
      };
      create_my_institution: {
        Args: {
          p_name: string;
          p_slug: string;
          p_institution_type?: string;
          p_eiin?: string;
          p_phone?: string;
          p_email?: string;
          p_address?: string;
        };
        Returns: Json;
      };
      assign_institution_member_by_email: {
        Args: {
          p_institution_id: string;
          p_email: string;
          p_role: string;
          p_designation?: string;
          p_subject?: string;
          p_permissions?: Json;
        };
        Returns: Json;
      };
      fire_institution_member: {
        Args: { p_institution_id: string; p_user_id: string };
        Returns: undefined;
      };
      list_institution_members: {
        Args: { p_institution_id: string };
        Returns: Json;
      };
      collect_payment: {
        Args: {
          p_institution_id: string;
          p_student_id: string;
          p_amount: number;
          p_method?: string;
          p_notes?: string;
          p_allow_advance?: boolean;
        };
        Returns: Json;
      };
      enroll_admission: {
        Args: {
          p_institution_id: string;
          p_admission_id: string;
          p_class_id?: string | null;
          p_section_id?: string | null;
          p_roll?: string | null;
          p_department?: string | null;
          p_student_code?: string | null;
          p_admission_fee?: number | null;
        };
        Returns: Json;
      };
      save_marks_bulk: {
        Args: {
          p_institution_id: string;
          p_exam_id: string;
          p_subject_id: string;
          p_entries: Json;
        };
        Returns: Json;
      };
      generate_monthly_fees: {
        Args: {
          p_institution_id: string;
          p_billing_month: string;
          p_class_id?: string | null;
          p_due_date?: string | null;
        };
        Returns: Json;
      };
      create_fee_invoices: {
        Args: {
          p_institution_id: string;
          p_student_id?: string | null;
          p_class_id?: string | null;
          p_category?: string;
          p_title?: string;
          p_amount?: number;
          p_due_date?: string | null;
          p_billing_month?: string | null;
        };
        Returns: Json;
      };
      bulk_import_students: {
        Args: {
          p_institution_id: string;
          p_class_id: string;
          p_section_id?: string | null;
          p_rows: Json;
          p_dry_run?: boolean;
        };
        Returns: Json;
      };
      save_attendance_bulk: {
        Args: {
          p_institution_id: string;
          p_class_id: string | null;
          p_section_id?: string | null;
          p_date?: string;
          p_entries?: Json;
        };
        Returns: Json;
      };
      link_teacher_to_member: {
        Args: {
          p_teacher_id: string;
          p_member_id: string;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}
