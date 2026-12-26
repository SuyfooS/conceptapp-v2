import type { ModuleIcon } from "@domain/modules";
import {
  Bell,
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  Clock,
  FileText,
  LayoutGrid,
  ListChecks,
  ListTodo,
  MessageCircle,
  NotebookPen,
  Send,
  Sparkles,
  Store,
  UtensilsCrossed,
} from "lucide-react";
import type { ReactNode } from "react";

/** The drawn icon for each icon name a manifest may use. */
export const moduleIcons: Record<ModuleIcon, ReactNode> = {
  calendar: <CalendarDays />,
  clock: <Clock />,
  utensils: <UtensilsCrossed />,
  store: <Store />,
  bell: <Bell />,
  list: <ListChecks />,
  chat: <MessageCircle />,
  documents: <FileText />,
  pad: <NotebookPen />,
  grid: <LayoutGrid />,
  send: <Send />,
  prep: <ListTodo />,
  book: <BookOpen />,
  chart: <ChartColumn />,
  sparkles: <Sparkles />,
  events: <CalendarClock />,
};
