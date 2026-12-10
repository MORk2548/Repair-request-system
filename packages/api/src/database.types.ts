
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "admin_audit_log": {
                  Row: {
                    "action": string,"actor_id": string,"created_at": string,"detail": NonNullable<Json>,"id": number,"target_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id": string,"created_at"?: string,"detail"?: NonNullable<Json>,"id"?: never,"target_id": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string,"created_at"?: string,"detail"?: NonNullable<Json>,"id"?: never,"target_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"branches": {
                  Row: {
                    "id": number,"is_active": boolean,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"is_active"?: boolean,"name": string
                  }
                  Update: {
                    "id"?: never,"is_active"?: boolean,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"categories": {
                  Row: {
                    "color": string,"id": number,"is_active": boolean,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"id"?: never,"is_active"?: boolean,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "color"?: string,"id"?: never,"is_active"?: boolean,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"check_types": {
                  Row: {
                    "id": number,"is_active": boolean,"items": (string)[],"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"is_active"?: boolean,"items": (string)[],"name": string
                  }
                  Update: {
                    "id"?: never,"is_active"?: boolean,"items"?: (string)[],"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"departments": {
                  Row: {
                    "id": number,"is_active": boolean,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"is_active"?: boolean,"name": string
                  }
                  Update: {
                    "id"?: never,"is_active"?: boolean,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"equipment": {
                  Row: {
                    "asset_tag": string,"branch_id": number | null,"brand": string | null,"department_id": number | null,"host_name": string | null,"id": number,"install_location": string | null,"model": string | null,"monitor_model": string | null,"monitor_serial_no": string | null,"name": string,"note": string | null,"purchase_date": string | null,"serial_no": string | null,"status": Database["public"]['Enums']["equipment_status"],"type_id": number | null,"updated_at": string,"user_name": string | null,"warranty_expires_on": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_tag": string,"branch_id"?: number | null,"brand"?: string | null,"department_id"?: number | null,"host_name"?: string | null,"id"?: never,"install_location"?: string | null,"model"?: string | null,"monitor_model"?: string | null,"monitor_serial_no"?: string | null,"name": string,"note"?: string | null,"purchase_date"?: string | null,"serial_no"?: string | null,"status"?: Database["public"]['Enums']["equipment_status"],"type_id"?: number | null,"updated_at"?: string,"user_name"?: string | null,"warranty_expires_on"?: string | null
                  }
                  Update: {
                    "asset_tag"?: string,"branch_id"?: number | null,"brand"?: string | null,"department_id"?: number | null,"host_name"?: string | null,"id"?: never,"install_location"?: string | null,"model"?: string | null,"monitor_model"?: string | null,"monitor_serial_no"?: string | null,"name"?: string,"note"?: string | null,"purchase_date"?: string | null,"serial_no"?: string | null,"status"?: Database["public"]['Enums']["equipment_status"],"type_id"?: number | null,"updated_at"?: string,"user_name"?: string | null,"warranty_expires_on"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "equipment_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "equipment_type_id_fkey"
      columns: ["type_id"]
isOneToOne: false
      referencedRelation: "equipment_types"
      referencedColumns: ["id"]
    }
                  ]
                },"equipment_types": {
                  Row: {
                    "id": number,"is_active": boolean,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"is_active"?: boolean,"name": string
                  }
                  Update: {
                    "id"?: never,"is_active"?: boolean,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"inspections": {
                  Row: {
                    "due_date": string,"id": number,"inspected_at": string,"inspected_by": string,"note": string | null,"plan_id": number,"result": Database["public"]['Enums']["inspection_result"],"results": NonNullable<Json>,"ticket_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "due_date": string,"id"?: never,"inspected_at"?: string,"inspected_by": string,"note"?: string | null,"plan_id": number,"result": Database["public"]['Enums']["inspection_result"],"results": NonNullable<Json>,"ticket_id"?: string | null
                  }
                  Update: {
                    "due_date"?: string,"id"?: never,"inspected_at"?: string,"inspected_by"?: string,"note"?: string | null,"plan_id"?: number,"result"?: Database["public"]['Enums']["inspection_result"],"results"?: NonNullable<Json>,"ticket_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "inspections_inspected_by_fkey"
      columns: ["inspected_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspections_inspected_by_fkey"
      columns: ["inspected_by"]
isOneToOne: false
      referencedRelation: "technician_options"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspections_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "maintenance_plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspections_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"job_runs": {
                  Row: {
                    "job": string,"last_error": string | null,"last_error_at": string | null,"last_ok_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "job": string,"last_error"?: string | null,"last_error_at"?: string | null,"last_ok_at"?: string
                  }
                  Update: {
                    "job"?: string,"last_error"?: string | null,"last_error_at"?: string | null,"last_ok_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"maintenance_plans": {
                  Row: {
                    "assignee_id": string,"check_type_id": number,"created_at": string,"equipment_id": number,"every": number,"id": number,"is_active": boolean,"note": string | null,"start_date": string,"unit": Database["public"]['Enums']["pm_unit"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_id": string,"check_type_id": number,"created_at"?: string,"equipment_id": number,"every": number,"id"?: never,"is_active"?: boolean,"note"?: string | null,"start_date": string,"unit": Database["public"]['Enums']["pm_unit"],"updated_at"?: string
                  }
                  Update: {
                    "assignee_id"?: string,"check_type_id"?: number,"created_at"?: string,"equipment_id"?: number,"every"?: number,"id"?: never,"is_active"?: boolean,"note"?: string | null,"start_date"?: string,"unit"?: Database["public"]['Enums']["pm_unit"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_plans_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_plans_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "technician_options"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_plans_check_type_id_fkey"
      columns: ["check_type_id"]
isOneToOne: false
      referencedRelation: "check_types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_plans_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "created_at": string,"event_id": number,"id": number,"read_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": number,"id"?: never,"read_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: number,"id"?: never,"read_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "ticket_events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "technician_options"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "branch_id": number | null,"created_at": string,"department_id": number | null,"display_name": string,"expo_push_token": string | null,"id": string,"is_active": boolean,"phone": string | null,"role": Database["public"]['Enums']["app_role"],"username": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id"?: number | null,"created_at"?: string,"department_id"?: number | null,"display_name": string,"expo_push_token"?: string | null,"id": string,"is_active"?: boolean,"phone"?: string | null,"role": Database["public"]['Enums']["app_role"],"username"?: string | null
                  }
                  Update: {
                    "branch_id"?: number | null,"created_at"?: string,"department_id"?: number | null,"display_name"?: string,"expo_push_token"?: string | null,"id"?: string,"is_active"?: boolean,"phone"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"username"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "profiles_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    }
                  ]
                },"status_transitions": {
                  Row: {
                    "from_status": Database["public"]['Enums']["ticket_status"],"role": Database["public"]['Enums']["app_role"],"to_status": Database["public"]['Enums']["ticket_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "from_status": Database["public"]['Enums']["ticket_status"],"role": Database["public"]['Enums']["app_role"],"to_status": Database["public"]['Enums']["ticket_status"]
                  }
                  Update: {
                    "from_status"?: Database["public"]['Enums']["ticket_status"],"role"?: Database["public"]['Enums']["app_role"],"to_status"?: Database["public"]['Enums']["ticket_status"]
                  }
                  Relationships: [
                    
                  ]
                },"ticket_attachments": {
                  Row: {
                    "created_at": string,"file_name": string,"id": number,"kind": string,"storage_path": string,"ticket_id": string,"uploader_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"file_name": string,"id"?: never,"kind"?: string,"storage_path": string,"ticket_id": string,"uploader_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"file_name"?: string,"id"?: never,"kind"?: string,"storage_path"?: string,"ticket_id"?: string,"uploader_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_attachments_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_attachments_uploader_id_fkey"
      columns: ["uploader_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_attachments_uploader_id_fkey"
      columns: ["uploader_id"]
isOneToOne: false
      referencedRelation: "technician_options"
      referencedColumns: ["id"]
    }
                  ]
                },"ticket_comments": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"id": number,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string,"body": string,"created_at"?: string,"id"?: never,"ticket_id": string
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"id"?: never,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_comments_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_comments_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "technician_options"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_comments_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"ticket_counters": {
                  Row: {
                    "last": number,"ym": string
                  }
                  ComputedFields: never
                  Insert: {
                    "last": number,"ym": string
                  }
                  Update: {
                    "last"?: number,"ym"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ticket_events": {
                  Row: {
                    "action": Database["public"]['Enums']["ticket_event_action"],"actor_id": string | null,"created_at": string,"detail": string | null,"from_status": Database["public"]['Enums']["ticket_status"] | null,"id": number,"ticket_id": string,"to_status": Database["public"]['Enums']["ticket_status"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": Database["public"]['Enums']["ticket_event_action"],"actor_id"?: string | null,"created_at"?: string,"detail"?: string | null,"from_status"?: Database["public"]['Enums']["ticket_status"] | null,"id"?: never,"ticket_id": string,"to_status"?: Database["public"]['Enums']["ticket_status"] | null
                  }
                  Update: {
                    "action"?: Database["public"]['Enums']["ticket_event_action"],"actor_id"?: string | null,"created_at"?: string,"detail"?: string | null,"from_status"?: Database["public"]['Enums']["ticket_status"] | null,"id"?: never,"ticket_id"?: string,"to_status"?: Database["public"]['Enums']["ticket_status"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ticket_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "technician_options"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ticket_events_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"tickets": {
                  Row: {
                    "assignee_id": string | null,"branch_id": number | null,"category_id": number,"client_request_id": string,"created_at": string,"description": string,"equipment_id": number | null,"id": string,"intake_channel": Database["public"]['Enums']["intake_channel"],"location": string,"priority": Database["public"]['Enums']["ticket_priority"],"repair_cost": number | null,"reporter_id": string,"resolution": string | null,"resolved_at": string | null,"scheduled_on": string | null,"stage_started_at": string,"status": Database["public"]['Enums']["ticket_status"],"ticket_no": string,"title": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_id"?: string | null,"branch_id"?: number | null,"category_id": number,"client_request_id": string,"created_at"?: string,"description": string,"equipment_id"?: number | null,"id"?: string,"intake_channel"?: Database["public"]['Enums']["intake_channel"],"location": string,"priority"?: Database["public"]['Enums']["ticket_priority"],"repair_cost"?: number | null,"reporter_id"?: string,"resolution"?: string | null,"resolved_at"?: string | null,"scheduled_on"?: string | null,"stage_started_at"?: string,"status"?: Database["public"]['Enums']["ticket_status"],"ticket_no": string,"title": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "assignee_id"?: string | null,"branch_id"?: number | null,"category_id"?: number,"client_request_id"?: string,"created_at"?: string,"description"?: string,"equipment_id"?: number | null,"id"?: string,"intake_channel"?: Database["public"]['Enums']["intake_channel"],"location"?: string,"priority"?: Database["public"]['Enums']["ticket_priority"],"repair_cost"?: number | null,"reporter_id"?: string,"resolution"?: string | null,"resolved_at"?: string | null,"scheduled_on"?: string | null,"stage_started_at"?: string,"status"?: Database["public"]['Enums']["ticket_status"],"ticket_no"?: string,"title"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "tickets_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "technician_options"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "equipment"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tickets_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "technician_options"
      referencedColumns: ["id"]
    }
                  ]
                },"web_push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": number,"p256dh": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: never,"p256dh": string,"user_id": string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: never,"p256dh"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "web_push_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "web_push_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "technician_options"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "technician_options": {
                  Row: {
                    "display_name": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "display_name"?: string | null,"id"?: string | null
                         }
                        Update: {
                           "display_name"?: string | null,"id"?: string | null
                         }
                        Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "auto_close_done_tickets":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"calendar_data":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
"can_add_photo":
{ Args: { "p_kind": string,"p_ticket_id": string }; Returns: boolean
                           },
"can_see_ticket":
{ Args: { "p_ticket_id": string }; Returns: boolean
                           },
"can_see_ticket_row":
{ Args: { "p_assignee_id": string,"p_reporter_id": string,"p_status": Database["public"]['Enums']["ticket_status"] }; Returns: boolean
                           },
"claim_push_token":
{ Args: { "p_token": string }; Returns: undefined
                           },
"complete_profile":
{ Args: { "p_phone": string,"p_username": string }; Returns: undefined
                           },
"create_ticket_on_behalf":
{ Args: { "p_channel": Database["public"]['Enums']["intake_channel"],"p_input": Json,"p_reporter_id": string }; Returns: {
              "assignee_id": string | null,
"branch_id": number | null,
"category_id": number,
"client_request_id": string,
"created_at": string,
"description": string,
"equipment_id": number | null,
"id": string,
"intake_channel": Database["public"]['Enums']["intake_channel"],
"location": string,
"priority": Database["public"]['Enums']["ticket_priority"],
"repair_cost": number | null,
"reporter_id": string,
"resolution": string | null,
"resolved_at": string | null,
"scheduled_on": string | null,
"stage_started_at": string,
"status": Database["public"]['Enums']["ticket_status"],
"ticket_no": string,
"title": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "tickets"
        isOneToOne: true
        isSetofReturn: false
      } },
"current_app_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["app_role"]
                           },
"dashboard_summary":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"delete_equipment":
{ Args: { "p_equipment_id": number }; Returns: undefined
                           },
"delete_ticket":
{ Args: { "p_ticket_id": string }; Returns: (string)[]
                           },
"equipment_history":
{ Args: { "p_equipment_id": number }; Returns: Json
                           },
"equipment_report":
{ Args: { "p_branch_id"?: number,"p_from": string,"p_to": string }; Returns: Json
                           },
"expired_closed_photos":
{ Args: { "p_days": number,"p_limit": number }; Returns: {
              "id": number,"storage_path": string
            }[]
                           },
"generate_ticket_no":
{ Args: { "at": string }; Returns: string
                           },
"import_equipment":
{ Args: { "p_rows": Json }; Returns: Json
                           },
"is_active_technician":
{ Args: { "p_user": string }; Returns: boolean
                           },
"is_attached_photo":
{ Args: { "p_path": string }; Returns: boolean
                           },
"job_health":
{ Args: Record<PropertyKey, never>; Returns: {
              "job": string,"last_error": string,"last_error_at": string,"last_ok_at": string
            }[]
                           },
"login_email":
{ Args: { "p_username": string }; Returns: string
                           },
"pm_due_dates":
{ Args: { "p_every": number,"p_from": string,"p_start": string,"p_to": string,"p_unit": Database["public"]['Enums']["pm_unit"] }; Returns: string[]
                           },
"pm_due_for_reminder":
{ Args: Record<PropertyKey, never>; Returns: {
              "assignee_id": string,"check_type": string,"due_date": string,"equipment_label": string,"overdue": boolean,"plan_id": number
            }[]
                           },
"pm_report":
{ Args: { "p_from": string,"p_to": string,"p_today"?: string }; Returns: Json
                           },
"purge_read_notifications":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"reassign_ticket":
{ Args: { "p_assignee": string,"p_expected_version": number,"p_reason": string,"p_ticket_id": string }; Returns: {
              "assignee_id": string | null,
"branch_id": number | null,
"category_id": number,
"client_request_id": string,
"created_at": string,
"description": string,
"equipment_id": number | null,
"id": string,
"intake_channel": Database["public"]['Enums']["intake_channel"],
"location": string,
"priority": Database["public"]['Enums']["ticket_priority"],
"repair_cost": number | null,
"reporter_id": string,
"resolution": string | null,
"resolved_at": string | null,
"scheduled_on": string | null,
"stage_started_at": string,
"status": Database["public"]['Enums']["ticket_status"],
"ticket_no": string,
"title": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "tickets"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_inspection":
{ Args: { "p_due_date": string,"p_note": string,"p_plan_id": number,"p_results": (boolean)[],"p_ticket": Json }; Returns: Json
                           },
"record_job_run":
{ Args: { "p_error"?: string,"p_job": string }; Returns: undefined
                           },
"request_photo_purge":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"request_pm_reminders":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"save_web_push_subscription":
{ Args: { "p_auth": string,"p_endpoint": string,"p_p256dh": string }; Returns: undefined
                           },
"schedule_ticket":
{ Args: { "p_date": string,"p_expected_version": number,"p_ticket_id": string }; Returns: {
              "assignee_id": string | null,
"branch_id": number | null,
"category_id": number,
"client_request_id": string,
"created_at": string,
"description": string,
"equipment_id": number | null,
"id": string,
"intake_channel": Database["public"]['Enums']["intake_channel"],
"location": string,
"priority": Database["public"]['Enums']["ticket_priority"],
"repair_cost": number | null,
"reporter_id": string,
"resolution": string | null,
"resolved_at": string | null,
"scheduled_on": string | null,
"stage_started_at": string,
"status": Database["public"]['Enums']["ticket_status"],
"ticket_no": string,
"title": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "tickets"
        isOneToOne: true
        isSetofReturn: false
      } },
"sync_equipment_status":
{ Args: { "p_equipment_id": number }; Returns: undefined
                           },
"ticket_overdue":
{ Args: { "p_created_at": string,"p_stage_started_at": string,"p_status": Database["public"]['Enums']["ticket_status"] }; Returns: boolean
                           },
"ticket_people":
{ Args: { "p_ticket_id": string }; Returns: {
              "display_name": string,"id": string,"phone": string
            }[]
                           },
"ticket_photo_object_count":
{ Args: { "p_ticket_id": string }; Returns: number
                           },
"ticket_rows":
{ Args: { "p_branch_id"?: number,"p_from": string,"p_to": string }; Returns: Json
                           },
"ticket_summary":
{ Args: { "p_branch_id"?: number,"p_from": string,"p_to": string }; Returns: Json
                           },
"transition_ticket":
{ Args: { "p_assignee"?: string,"p_cost"?: number,"p_expected_version": number,"p_resolution"?: string,"p_ticket_id": string,"p_to": Database["public"]['Enums']["ticket_status"] }; Returns: {
              "assignee_id": string | null,
"branch_id": number | null,
"category_id": number,
"client_request_id": string,
"created_at": string,
"description": string,
"equipment_id": number | null,
"id": string,
"intake_channel": Database["public"]['Enums']["intake_channel"],
"location": string,
"priority": Database["public"]['Enums']["ticket_priority"],
"repair_cost": number | null,
"reporter_id": string,
"resolution": string | null,
"resolved_at": string | null,
"scheduled_on": string | null,
"stage_started_at": string,
"status": Database["public"]['Enums']["ticket_status"],
"ticket_no": string,
"title": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "tickets"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_ticket_details":
{ Args: { "p_category_id": number,"p_description": string,"p_expected_version": number,"p_location": string,"p_priority": Database["public"]['Enums']["ticket_priority"],"p_ticket_id": string,"p_title": string }; Returns: {
              "assignee_id": string | null,
"branch_id": number | null,
"category_id": number,
"client_request_id": string,
"created_at": string,
"description": string,
"equipment_id": number | null,
"id": string,
"intake_channel": Database["public"]['Enums']["intake_channel"],
"location": string,
"priority": Database["public"]['Enums']["ticket_priority"],
"repair_cost": number | null,
"reporter_id": string,
"resolution": string | null,
"resolved_at": string | null,
"scheduled_on": string | null,
"stage_started_at": string,
"status": Database["public"]['Enums']["ticket_status"],
"ticket_no": string,
"title": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "tickets"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            "app_role": "reporter"|"technician"|"admin","equipment_status": "active"|"under_repair"|"retired"|"defect","inspection_result": "pass"|"fail","intake_channel": "self"|"phone"|"walk_in"|"email","pm_unit": "day"|"week"|"month","ticket_event_action": "created"|"status"|"assigned"|"reassigned"|"comment"|"edited"|"scheduled","ticket_priority": "low"|"normal"|"urgent","ticket_status": "new"|"assigned"|"in_progress"|"on_hold"|"done"|"closed"|"cancelled"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "app_role": ["reporter", "technician", "admin"],"equipment_status": ["active", "under_repair", "retired", "defect"],"inspection_result": ["pass", "fail"],"intake_channel": ["self", "phone", "walk_in", "email"],"pm_unit": ["day", "week", "month"],"ticket_event_action": ["created", "status", "assigned", "reassigned", "comment", "edited", "scheduled"],"ticket_priority": ["low", "normal", "urgent"],"ticket_status": ["new", "assigned", "in_progress", "on_hold", "done", "closed", "cancelled"]
          }
        }
} as const
