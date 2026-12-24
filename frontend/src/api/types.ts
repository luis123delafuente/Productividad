export type TaskStatus = "Pendiente" | "En proceso" | "Terminado";
export type TaskPriority = "Alta" | "Media" | "Baja";
export type SortMode = "priority" | "due_date" | "none" | "manual";

export interface Category {
  id: number;
  name: string;
  slug: string;
  /** "#rrggbb" de sus tareas en el calendario; null = color por defecto. */
  color: string | null;
  is_archived: boolean;
  archived_at: string | null;
  active_project_count: number;
  archived_project_count: number;
}

export interface Project {
  id: number;
  category_id: number;
  name: string;
  description: string | null;
  client: string | null;
  is_archived: boolean;
  archived_at: string | null;
  created_at: string;
  /** Abiertas. */
  task_count: number;
  blocked_count: number;
  overdue_count: number;
  /** Del plan del repo si lo hay; si no, de todas sus tareas, archivadas incluidas. */
  progress_done: number;
  progress_total: number;
  has_plan: boolean;
  last_activity_at: string | null;
  /** Con tareas abiertas y sin actividad en dos semanas. */
  stalled: boolean;
}

export interface Subtask {
  id: number;
  task_id: number;
  name: string;
  is_checked: boolean;
}

export interface TaskImage {
  id: number;
  task_id: number;
  filename: string;
  content_type: string;
  created_at: string;
}

/** Tareas que solo cambian en el número final («Clase 1», «Clase 2»…). */
export interface TaskSeries {
  key: string;
  number: number;
  done: number;
  total: number;
}

export interface Task {
  id: number;
  project_id: number | null;
  project_name: string | null;
  /** Bloque del proyecto. */
  category_id?: number | null;
  name: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  /** "HH:MM" dentro de due_date; null si la tarea solo tiene dia. */
  due_time: string | null;
  /** Planificacion en el calendario de la app: "YYYY-MM-DDTHH:MM:SS" en hora
   * local, sin zona. null = sin planificar. Nunca se envia a Google. */
  planned_start: string | null;
  planned_minutes: number | null;
  created_at: string;
  is_archived: boolean;
  archived_at: string | null;
  in_today: boolean;
  /** "Ahora no": sale plegada en "Más adelante". Independiente de la prioridad. */
  postponed: boolean;
  /** Espera a alguien: qué, de quién y cuándo reclamarlo. Sin `waiting_for` no espera. */
  waiting_for: string | null;
  waiting_on: string | null;
  follow_up_date: string | null;
  /** Qué falta para terminarla, en una frase. */
  remaining: string | null;
  /** Código e hito, si viene del plan de un repo. */
  plan_ref: string | null;
  plan_milestone: string | null;
  /** Espera a alguien o a otra tarea del plan que sigue abierta (`blocked_by`). */
  blocked: boolean;
  blocked_by: { ref: string; name: string }[];
  /** Solo en Pendientes y Por colocar. */
  series: TaskSeries | null;
  google_event_id: string | null;
  calendar_sync_warning: string | null;
  subtasks: Subtask[];
  images: TaskImage[];
}

export interface TodayResponse {
  selected: Task[];
  suggestions: Task[];
  /** Días organizados de los últimos 10 laborables. */
  organized_days: number;
}

/** Tareas abiertas que no están en Hoy, ya ordenadas por el backend. */
export interface PendingResponse {
  urgentes: Task[];
  /** Sin proyecto: apuntadas al vuelo, por clasificar. */
  bandeja: Task[];
  pendientes: Task[];
  bloqueadas: Task[];
  mas_adelante: Task[];
}

/** Tareas por colocar en el calendario, ya ordenadas por el backend. */
export interface PlaceableResponse extends PendingResponse {
  hoy: Task[];
}

export type KanbanColumns = Record<TaskStatus, Task[]>;

export interface CalendarStatus {
  connected: boolean;
  needs_reauth: boolean;
  google_account_email: string | null;
}

export interface GoogleCalendar {
  id: string;
  name: string;
  visible: boolean;
  color: string | null;
}

export interface GoogleCalendars {
  /** Falta el permiso de listar calendarios: hay que volver a conectar. */
  needs_permission: boolean;
  error: boolean;
  calendars: GoogleCalendar[];
}

/** Regla de color: los eventos de Google cuyo titulo contiene `keyword` se
 * pintan con `color` ("#rrggbb"). Gana la primera que coincide. */
export interface ColorRule {
  id: number;
  keyword: string;
  color: string;
}

/** Evento de Google Calendar, de solo lectura. Con `all_day`, start/end son
 * fechas "YYYY-MM-DD" (end exclusivo); si no, ISO 8601 con zona. */
export interface AgendaEvent {
  id: string;
  summary: string;
  start: string;
  end: string | null;
  all_day: boolean;
  calendar_id: string;
  calendar_name: string;
  /** Color del calendario elegido en Ajustes; null = gris. */
  color: string | null;
}

export interface AgendaGoogleStatus {
  connected: boolean;
  needs_reauth: boolean;
  /** Conectado, pero la lectura de eventos fallo. */
  error: boolean;
  /** Calendarios que no se pudieron leer; los demas si. */
  failed_calendars: string[];
}

export interface Agenda {
  blocks: Task[];
  deadlines: Task[];
  events: AgendaEvent[];
  google: AgendaGoogleStatus;
}
