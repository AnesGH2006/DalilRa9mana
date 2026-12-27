import { Switch, Route, Link, useLocation } from "wouter";
import { ThemeProvider, useTheme } from "@/contexts/theme-provider";
import { LanguageProvider, useLanguage } from "@/contexts/language-provider";
import { Toaster } from "@/components/ui/toaster";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import {
  LayoutDashboard, Users, Moon, Sun, LogOut, BookOpen, Menu, X,
  ClipboardList, GraduationCap, Compass, Database, Settings,
  ChevronDown, FileSpreadsheet, BarChart3, UserX, List, CheckSquare,
  User, BarChart2, CalendarOff, UserCheck, RefreshCw, AlertCircle,
  TrendingUp, Star, CreditCard, Upload, FileText, Archive,
  CircleArrowRight, MessageSquare, MessageCircle, CircleDot, Trophy, FileBarChart, Bot, Download, Send,
  ScanLine, Shield, Calendar, CalendarDays, Shuffle, MapPin, School, Bell, Search, Sparkles, Megaphone, Target, Play, Table2,
} from "lucide-react";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { SCHOOL_STAGE } from "@/lib/deployment";
import { QuickImportDialog } from "@/components/quick-import";
import AiChatWidget from "@/components/ai-chat-widget";
import { motion, AnimatePresence } from "framer-motion";
import { useState, useEffect, useRef } from "react";
import Dashboard from "@/pages/dashboard";
import Students from "@/pages/students";
import Results from "@/pages/results";
import SubjectsPage from "@/pages/subjects";
import YearEnd from "@/pages/yearend";
import YearEndPassed from "@/pages/yearend-passed";
import YearEndFailed from "@/pages/yearend-failed";
import YearEndMustarrak from "@/pages/yearend-mustarrak";
import YearEndRecovery from "@/pages/yearend-recovery";
import YearEndGuides from "@/pages/yearend-guides";
import YearEndFinal from "@/pages/yearend-final";
import ImportPage from "@/pages/import";
import ArchivePage from "@/pages/archive";
import SettingsPage from "@/pages/settings";
import BEMPage from "@/pages/bem";
import BacPage from "@/pages/bac";
import ExamResultsPage from "@/pages/exam-results";
import AbsencesPage from "@/pages/absences-page";
import RepeatersPage from "@/pages/repeaters";
import OrientationResultsPage from "@/pages/orientation-results";
import PreOrientTrackingPage from "@/pages/preorient-tracking";
import PreOrientFirstPage from "@/pages/preorient-first";
import PreOrientSecondPage from "@/pages/preorient-second";
import PreOrientFinalPage from "@/pages/preorient-final";
import PreOrientReportsPage from "@/pages/preorient-reports";
import OrientationWishesPage from "@/pages/orientation-wishes";
import OrientationWorkflowPage from "@/pages/orientation-workflow";
import TransferResultsPage from "@/pages/transfer-results";
import CouncilsPage from "@/pages/councils";
import AnalyticsPage from "@/pages/analytics";
import ReportsPage from "@/pages/reports";
import SubscriptionPage from "@/pages/subscription";
import AdminPage from "@/pages/admin";
import AssistantPage from "@/pages/assistant";
import PedagogyCenterPage from "@/pages/pedagogy-center";
import ParentAssistantPage from "@/pages/parent-assistant";
import AgentSetupPage from "@/pages/agent-setup";
import PaywallScreen from "@/pages/paywall";
import NotFound from "@/pages/not-found";
import UploadGradesOcrPage from "@/pages/upload-grades-ocr";
import ExcelSmartPage from "@/pages/excel-smart";
import MembersPage from "@/pages/members";
import MyChildPage from "@/pages/my-child";
import ParentRegisterPage from "@/pages/parent-register";
import InvitePage from "@/pages/invite";
import LessonPlanPage from "@/pages/lesson-plan";
import MissingGradesPage from "@/pages/missing-grades";
import SmsPage from "@/pages/sms";
import WhatsAppPage from "@/pages/whatsapp";
import PaymentDemoPage from "@/pages/payment-demo";
import AuditLogPage from "@/pages/audit-log";
import ClassBalancerPage from "@/pages/class-balancer";
import TimetablePage from "@/pages/timetable";
import ExamOperationsPage from "@/pages/exam-operations";
import ExamReportsPage from "@/pages/exam-reports";
import FetRgfPage from "@/pages/fet-rgf";
import CensusPage from "@/pages/census";
import AssessmentsPage from "@/pages/assessments";
import GuidePage from "@/pages/guide";
import AnnouncementsPage from "@/pages/announcements";
import StaffAttendancePage from "@/pages/staff-attendance";
import StudentCardPage from "@/pages/student-card";
import WeeklyReportPage from "@/pages/weekly-report";
import SubjectAnalysisPage from "@/pages/subject-analysis";
import TeacherHomePage from "@/pages/teacher-home";
import { AppTour, TourRestartButton } from "@/components/app-tour";
import ExcelInjectionPage from "@/pages/excel-injection";
import {
  DEFAULT_STAFF_PERMISSIONS,
  appPathForPermission,
  permissionForAppPath,
  type StaffPermission,
} from "@shared/member-permissions";
import PaymentReturnPage from "@/pages/Payment-return";
// ── Types ─────────────────────────────────────────────────────────────────────
interface NavItemDef {
  href: string;
  icon: React.ElementType;
  labelKey: string;
  badge?: string;
  accent?: string;
  label?: string;
}
interface SectionDef {
  id: string;
  icon: React.ElementType;
  labelKey: string;
  color: string;
  gradient: string;
  items: NavItemDef[];
}

function subscriptionIsUnexpired(expiresAt?: string | null): boolean {
  if (!expiresAt) return true;
  // 3-day grace window matches server-side SUBSCRIPTION_GRACE_DAYS.
  return new Date(expiresAt).getTime() > Date.now() - 3 * 86400000;
}

function subscriptionInGrace(user: import("@/hooks/use-auth").AuthUser | null): boolean {
  const exp = user?.memberContext?.schoolSubscriptionExpiresAt ?? user?.subscriptionExpiresAt;
  if (!exp) return false;
  const t = new Date(exp).getTime();
  return Number.isFinite(t) && t <= Date.now() && t > Date.now() - 3 * 86400000;
}

function schoolSubscriptionExpired(user: import("@/hooks/use-auth").AuthUser | null): boolean {
  const member = user?.memberContext;
  const schoolPlan = member?.schoolSubscriptionPlan;
  return !!member
    && (schoolPlan === "basic" || schoolPlan === "pro")
    && !subscriptionIsUnexpired(member.schoolSubscriptionExpiresAt);
}

function hasFreeTierAccess(user: import("@/hooks/use-auth").AuthUser | null): boolean {
  if (!user || user.role === "admin") return false;
  if (user.memberContext) {
    return user.memberContext.role !== "parent"
      && (user.memberContext.schoolSubscriptionPlan === "free" || schoolSubscriptionExpired(user));
  }
  return user.subscriptionStatus === "active"
    && (user.subscriptionPlan === "free" || !subscriptionIsUnexpired(user.subscriptionExpiresAt));
}

// ── Sidebar sections ──────────────────────────────────────────────────────────
const SECTIONS: SectionDef[] = [
  {
    id: "students", icon: Users, labelKey: "nav.students_section",
    color: "text-blue-400", gradient: "from-blue-500 to-blue-700",
    items: [
      { href: "/",         icon: LayoutDashboard, labelKey: "nav.dashboard" },
      { href: "/students", icon: List,            labelKey: "nav.students"  },
      { href: "/sms", icon: MessageSquare, labelKey: "nav.sms", label: "الرسائل SMS" },
      { href: "/whatsapp", icon: MessageCircle, labelKey: "nav.whatsapp", label: "واتساب وأولياء الأمور" },
      { href: "/guide", icon: BookOpen, labelKey: "nav.guide", label: "دليل الاستخدام" },
    ],
  },
  {
    id: "results", icon: ClipboardList, labelKey: "nav.results_section",
    color: "text-violet-400", gradient: "from-violet-500 to-purple-700",
    items: [
      { href: "/results",              icon: ClipboardList,  labelKey: "nav.results"           },
      { href: "/exam-results",         icon: BarChart2,      labelKey: "nav.exam_results"      },
      { href: "/subjects",             icon: BarChart3,      labelKey: "nav.subjects"          },
      { href: "/subject-analysis",     icon: Target,         labelKey: "nav.subject_analysis", label: "تحليل المادة" },
      { href: "/absences",             icon: CalendarOff,    labelKey: "nav.absences"          },
      { href: "/missing-grades",       icon: UserX,          labelKey: "nav.missing_grades"   },
      { href: "/repeaters",            icon: UserCheck,      labelKey: "nav.repeaters"         },
      { href: "/failed",               icon: AlertCircle,    labelKey: "nav.failed"            },
      { href: "/councils",             icon: ClipboardList,  labelKey: "nav.councils"         },
      { href: "/bem",                  icon: GraduationCap,  labelKey: "nav.bem"              },
      { href: "/orientation-results",  icon: Compass,        labelKey: "nav.orient_results"   },
      { href: "/transfer-results",     icon: RefreshCw,      labelKey: "nav.transfer_results" },
    ],
  },
  {
    id: "yearend", icon: GraduationCap, labelKey: "nav.yearend_section",
    color: "text-emerald-400", gradient: "from-emerald-500 to-green-700",
    items: [
      { href: "/yearend",              icon: CheckSquare,      labelKey: "nav.yearend"          },
      { href: "/yearend/passed",       icon: Users,            labelKey: "nav.passed_list"      },
      { href: "/yearend/failed",       icon: AlertCircle,      labelKey: "nav.failed_list"      },
      { href: "/yearend/mustarrak",    icon: RefreshCw,        labelKey: "nav.mustarrak_list"   },
      { href: "/yearend/recovery",     icon: BarChart2,        labelKey: "nav.recovery_results" },
      { href: "/yearend/guides",       icon: Compass,          labelKey: "nav.guides_list"      },
      { href: "/yearend/final",        icon: ClipboardList,    labelKey: "nav.final_list"       },
    ],
  },
  {
    id: "analytics", icon: TrendingUp, labelKey: "nav.analytics_section",
    color: "text-cyan-400", gradient: "from-cyan-500 to-blue-600",
    items: [
      { href: "/analytics", icon: BarChart3, labelKey: "nav.analytics", accent: "text-cyan-400" },
      { href: "/reports",   icon: FileText,  labelKey: "nav.reports",   accent: "text-cyan-400" },
      { href: "/exam-reports", icon: FileText, labelKey: "nav.exam_reports", accent: "text-cyan-400" },
      { href: "/fet-rgf", icon: FileSpreadsheet, labelKey: "nav.fet_rgf", accent: "text-violet-400" },
      { href: "/census", icon: FileSpreadsheet, labelKey: "nav.census", accent: "text-emerald-400" },
    ],
  },
  {
    id: "orient", icon: Compass, labelKey: "nav.orient_section",
    color: "text-amber-400", gradient: "from-amber-500 to-orange-700",
    items: [
      { href: "/preorient/tracking", icon: ClipboardList, labelKey: "nav.orient_tracking" },
      { href: "/preorient/first",    icon: CircleArrowRight, labelKey: "nav.orient_first"    },
      { href: "/preorient/wishes",   icon: ClipboardList, labelKey: "nav.orient_wishes"   },
      { href: "/preorient/second",   icon: CircleDot,    labelKey: "nav.orient_second"   },
      { href: "/preorient/final",    icon: Trophy,       labelKey: "nav.orient_final"    },
      { href: "/preorient/reports",  icon: FileBarChart, labelKey: "nav.orient_reports"  },
      { href: "/orientation",       icon: Send,         labelKey: "nav.orient_final", label: "دورة التوجيه" },
    ],
  },
  {
    id: "planning", icon: Calendar, labelKey: "nav.planning_section",
    color: "text-teal-400", gradient: "from-teal-500 to-cyan-700",
    items: [
      { href: "/class-balancer", icon: Shuffle,  labelKey: "nav.class_balancer" },
      { href: "/timetable",      icon: Calendar, labelKey: "nav.timetable"      },
      { href: "/assessments",    icon: CalendarDays, labelKey: "nav.assessments" },
      { href: "/exams",          icon: Shield,      labelKey: "nav.exams"       },
    ],
  },
  {
    id: "school-life", icon: Megaphone, labelKey: "nav.school_life", label: "الحياة المدرسية",
    color: "text-rose-400", gradient: "from-rose-500 to-pink-700",
    items: [
      { href: "/announcements",  icon: Megaphone,   labelKey: "nav.announcements", label: "الإعلانات" },
      { href: "/staff-attendance", icon: UserCheck, labelKey: "nav.staff_attendance", label: "حضور الطاقم" },
      { href: "/weekly-report",  icon: FileText,    labelKey: "nav.weekly_report", label: "التقرير الأسبوعي" },
    ],
  },
  {
    id: "assistant", icon: Bot, labelKey: "nav.assistant_section",
    color: "text-fuchsia-400", gradient: "from-fuchsia-500 to-pink-700",
    items: [
      { href: "/assistant", icon: Bot, labelKey: "nav.assistant" },
      { href: "/pedagogy-center", icon: ClipboardList, labelKey: "nav.pedagogy" },
      { href: "/lesson-plan", icon: Sparkles, labelKey: "nav.lesson_plan" },
    ],
  },
  {
    id: "data", icon: Database, labelKey: "nav.data_section",
    color: "text-sky-400", gradient: "from-sky-500 to-cyan-700",
    items: [
      { href: "/import",            icon: FileSpreadsheet, labelKey: "nav.import"       },
      { href: "/excel-injection",   icon: FileSpreadsheet, labelKey: "nav.excel_injection" },
      { href: "/excel-smart",       icon: Table2,          labelKey: "nav.excel_smart"   },
      { href: "/upload-grades-ocr", icon: ScanLine,        labelKey: "nav.ocr_upload"  },
      { href: "/archive",           icon: Archive,          labelKey: "nav.archive"     },
      { href: "/agent",    icon: Bot,              labelKey: "nav.agent"    },
    ],
  },
  {
    id: "more", icon: Settings, labelKey: "nav.more_section",
    color: "text-slate-400", gradient: "from-slate-500 to-slate-700",
    items: [
      { href: "/settings",      icon: Settings,    labelKey: "nav.settings"     },
      { href: "/account",       icon: User,        labelKey: "nav.account"      },
      { href: "/subscription",  icon: CreditCard,  labelKey: "nav.subscription", badge: "PRO" },
      { href: "/members",       icon: Users,       labelKey: "nav.members"      },
      { href: "/audit-log",     icon: Shield,      labelKey: "nav.audit_log"    },
      { href: "/admin",         icon: Star,        labelKey: "nav.admin"        },
    ],
  },
];

// ── Top-menu groups (5 menus) ────────────────────────────────────────────────
// The desktop top bar shows five menus; each gathers whole sections plus
// optional per-item include/exclude rules. Every page stays reachable.
interface TopGroupMember { section: string; only?: string[]; exclude?: string[] }
interface TopGroupDef {
  id: string; labelKey: string; icon: React.ElementType; color: string;
  members: TopGroupMember[];
}

const TOP_GROUPS: TopGroupDef[] = [
  {
    id: "home", labelKey: "nav.group_home", icon: LayoutDashboard, color: "text-blue-400",
    members: [
      { section: "child" },
      { section: "students", only: ["/", "/guide"] },
      { section: "school-life" },
    ],
  },
  {
    id: "students", labelKey: "nav.students_section", icon: Users, color: "text-sky-400",
    members: [
      { section: "students", exclude: ["/", "/guide"] },
      { section: "data", exclude: ["/agent"] },
    ],
  },
  {
    id: "results", labelKey: "nav.results_section", icon: ClipboardList, color: "text-violet-400",
    members: [
      { section: "results" },
      { section: "yearend" },
      { section: "analytics" },
    ],
  },
  {
    id: "orient", labelKey: "nav.group_orient", icon: Compass, color: "text-amber-400",
    members: [
      { section: "orient" },
      { section: "planning" },
    ],
  },
  {
    id: "more", labelKey: "nav.more_section", icon: Settings, color: "text-slate-400",
    members: [
      { section: "assistant" },
      { section: "data", only: ["/agent"] },
      { section: "more" },
    ],
  },
];

interface TopGroup extends TopGroupDef { items: NavItemDef[] }

/** Flatten the permission-filtered sections into the five top-menu groups. */
function buildTopGroups(sections: SectionDef[]): TopGroup[] {
  const seen = new Set<string>();
  return TOP_GROUPS.map(group => {
    const items: NavItemDef[] = [];
    for (const member of group.members) {
      const section = sections.find(sec => sec.id === member.section);
      if (!section) continue;
      for (const item of section.items) {
        if (member.only && !member.only.includes(item.href)) continue;
        if (member.exclude?.includes(item.href)) continue;
        if (seen.has(`${group.id}:${item.href}`)) continue;
        seen.add(`${group.id}:${item.href}`);
        items.push(item);
      }
    }
    return { ...group, items };
  }).filter(group => group.items.length > 0);
}

// Nav sections shown to PARENT sub-accounts (read-only child view)
const PARENT_SECTIONS: SectionDef[] = [
  {
    id: "child", icon: User, labelKey: "nav.my_child",
    color: "text-emerald-400", gradient: "from-emerald-500 to-green-700",
    items: [
      { href: "/my-child", icon: GraduationCap, labelKey: "nav.my_child" },
      { href: "/parent-assistant", icon: Bot, labelKey: "nav.parent_assistant" },
      { href: "/subscription", icon: CreditCard, labelKey: "nav.subscription" },
    ],
  },
];

/** Choose the nav sections to display based on the logged-in user's role. */
function getNavSections(user: import("@/hooks/use-auth").AuthUser | null): SectionDef[] {
  const stageSections = SECTIONS.map(section => {
    const items = section.items.filter(item => {
      if (section.id === "orient") {
        // /orientation is the lycée workflow — moyen schools use /preorient/* instead.
        return SCHOOL_STAGE === "lycee" ? item.href === "/orientation" : item.href !== "/orientation";
      }
      if (section.id === "results") {
        if (SCHOOL_STAGE === "lycee") return item.href !== "/bem" && item.href !== "/orientation-results";
        return item.href !== "/bac-results";
      }
      if (section.id === "yearend" && SCHOOL_STAGE === "lycee") return item.href !== "/yearend/guides";
      return true;
    });
    if (SCHOOL_STAGE === "lycee" && section.id === "results") {
      items.push({ href: "/bac-results", icon: GraduationCap, labelKey: "nav.bac_results" });
    }
    return { ...section, items };
  }).filter(section => section.items.length > 0);
  const role = user?.memberContext?.role;
  if (role === "parent")  return PARENT_SECTIONS;
  const isStandaloneStaffPlan = user?.subscriptionPlan === "staff"
    && user.subscriptionStatus === "active"
    && subscriptionIsUnexpired(user.subscriptionExpiresAt)
    && !user.memberContext
    && user.role !== "admin";
  if (isStandaloneStaffPlan) {
    const permissions = new Set<StaffPermission>(DEFAULT_STAFF_PERMISSIONS.teacher.filter(permission => permission !== "dashboard"));
    const allowedNonPermissionPaths = new Set(["/settings", "/account", "/subscription"]);
    return stageSections.map(section => ({
      ...section,
      items: section.items.filter(item => {
        const permission = permissionForAppPath(item.href);
        return permission
          ? permissions.has(permission)
          : allowedNonPermissionPaths.has(item.href);
      }),
    })).filter(section => section.items.length > 0);
  }
  if (role === "teacher" || role === "supervisor" || role === "counselor") {
    const permissions = user?.memberContext?.permissions ?? [];
    const allowedNonPermissionPaths = new Set(["/settings", "/account", "/subscription"]);
    let sections = stageSections.map(section => ({
      ...section,
      items: section.items.filter(item => {
        const permission = permissionForAppPath(item.href);
        return permission
          ? permissions.includes(permission)
          : allowedNonPermissionPaths.has(item.href);
      }),
    })).filter(section => section.items.length > 0);

    if (hasFreeTierAccess(user)) {
      const freePaths = new Set(["/", "/results", "/subjects", "/settings", "/account", "/subscription"]);
      sections = sections.map(section => ({
        ...section,
        items: section.items.filter(item => freePaths.has(item.href)),
      })).filter(section => section.items.length > 0);
    }
    return sections;
  }
  if (hasFreeTierAccess(user)) {
    const freePaths = new Set(["/", "/students", "/results", "/subjects", "/import", "/settings", "/account", "/subscription"]);
    return stageSections.map(section => ({
      ...section,
      items: section.items.filter(item => freePaths.has(item.href)),
    })).filter(section => section.items.length > 0);
  }
  return stageSections;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function isActive(href: string, loc: string): boolean {
  if (href === "/") return loc === "/";
  return loc === href || loc.startsWith(href + "/");
}
function sectionHasActive(section: SectionDef, loc: string): boolean {
  return section.items.some(item => isActive(item.href, loc));
}

// ── Nav item ──────────────────────────────────────────────────────────────────
function NavItem({ item, loc, onClick }: { item: NavItemDef; loc: string; onClick?: () => void }) {
  const { t } = useLanguage();
  const active = isActive(item.href, loc);
  return (
    <Link href={item.href} onClick={onClick}>
      <motion.div
        className={`flex items-center gap-2.5 px-3 py-[7px] rounded-lg cursor-pointer relative group
          ${active ? "text-white" : "text-slate-400 hover:text-slate-200"}`}
        whileHover={{ x: active ? 0 : 3, backgroundColor: active ? undefined : "rgba(255,255,255,0.06)" }}
        whileTap={{ scale: 0.97 }}
        transition={{ type: "spring", stiffness: 380, damping: 28 }}
      >
        {active && (
          <motion.div
            className="absolute inset-0 rounded-lg bg-gradient-to-r from-white/[0.13] to-white/[0.07]"
            layoutId="activeNavItem"
            transition={{ type: "spring", stiffness: 400, damping: 35, mass: 0.8 }}
            style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,0.10)" }}
          />
        )}
        {active && (
          <motion.div
            className="absolute start-0 inset-y-[5px] w-[3px] bg-gradient-to-b from-blue-300 to-indigo-400 rounded-full"
            layoutId="activeNavBar"
            transition={{ type: "spring", stiffness: 400, damping: 35, mass: 0.8 }}
            style={{ boxShadow: "0 0 8px 1px rgba(99,149,255,0.6)" }}
          />
        )}
        <item.icon className={`w-3.5 h-3.5 shrink-0 relative z-10 transition-colors duration-150 ${active ? "text-blue-200" : item.accent || "text-slate-500 group-hover:text-slate-300"}`} />
        <span className="text-[12px] relative z-10 flex-1 transition-colors duration-150 leading-none">{t(item.labelKey)}</span>
        {item.badge && (
          <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold relative z-10 ${
            item.badge === "PRO"
              ? "bg-gradient-to-r from-violet-500 to-purple-600 text-white shadow-sm shadow-violet-500/30"
              : "bg-amber-500/20 text-amber-400"
          }`}>
            {item.badge}
          </span>
        )}
      </motion.div>
    </Link>
  );
}

// ── Collapsible section ───────────────────────────────────────────────────────
function SidebarSection({ section, loc, onItemClick }: {
  section: SectionDef; loc: string; onItemClick?: () => void;
}) {
  const { t } = useLanguage();
  const hasActive = sectionHasActive(section, loc);
  const [open, setOpen] = useState(hasActive);
  useEffect(() => { if (hasActive) setOpen(true); }, [hasActive]);

  return (
    <div className="space-y-0.5">
      <motion.button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-start group"
        whileHover={{ backgroundColor: "rgba(255,255,255,0.05)" }}
        whileTap={{ scale: 0.98 }}
        transition={{ type: "spring", stiffness: 380, damping: 28 }}
      >
        <section.icon className={`w-3 h-3 shrink-0 transition-colors duration-150 ${hasActive ? section.color : "text-slate-600 group-hover:text-slate-400"}`} />
        <span className={`text-[10px] font-bold uppercase tracking-[0.08em] flex-1 transition-colors duration-150 ${hasActive ? "text-slate-300" : "text-slate-600 group-hover:text-slate-400"}`}>
          {t(section.labelKey)}
        </span>
        <motion.div
          animate={{ rotate: open ? 0 : -90 }}
          transition={{ type: "spring", stiffness: 300, damping: 24 }}
        >
          <ChevronDown className="w-2.5 h-2.5 text-slate-700" />
        </motion.div>
      </motion.button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 30, mass: 0.7 }}
            className="overflow-hidden ps-2 space-y-0.5"
          >
            {section.items.map((item, i) => (
              <motion.div key={item.href}
                initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }}
                transition={{ type: "spring", stiffness: 340, damping: 26, delay: i * 0.02 }}>
                <NavItem item={item} loc={loc} onClick={onItemClick} />
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Mobile Sidebar Content (drawer) ──────────────────────────────────────────
function MobileSidebarContent({ onClose }: { onClose: () => void }) {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const [loc] = useLocation();
  const [importOpen, setImportOpen] = useState(false);
  const isParent = user?.memberContext?.role === "parent";

  return (
    <div className="flex flex-col h-full sidebar-mesh text-white overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center"
            style={{ boxShadow: "0 0 12px 2px rgba(79,120,255,0.4)" }}>
            <BookOpen className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="font-extrabold text-[13px] bg-gradient-to-r from-blue-300 via-indigo-200 to-sky-300 bg-clip-text text-transparent">
            {t("appName")}
          </span>
        </div>
        <motion.button onClick={onClose} className="text-slate-500 hover:text-slate-200 transition-colors" whileTap={{ scale: 0.9 }}>
          <X className="w-4 h-4" />
        </motion.button>
      </div>
      {!isParent && (
        <div className="px-3 py-2 border-b border-white/[0.06]">
          <Button size="sm" onClick={() => { setImportOpen(true); onClose(); }}
            className="w-full gap-1.5 h-8 text-xs font-semibold bg-gradient-to-r from-sky-500 to-blue-600 text-white border-0">
            <Upload className="w-3.5 h-3.5" />
            استيراد
          </Button>
        </div>
      )}
      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-2 py-2.5 space-y-px scrollbar-thin scrollbar-track-transparent scrollbar-thumb-white/10">
        {getNavSections(user).map((section, i) => (
          <motion.div key={section.id}
            initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.03, duration: 0.25 }}>
            <SidebarSection section={section} loc={loc} onItemClick={onClose} />
          </motion.div>
        ))}
      </nav>
      <PwaInstallButton />
      {/* WhatsApp Support Button */}
      <WhatsAppSupportButton />
      {!isParent && (
        <div className="mx-2 mb-2 rounded-xl overflow-hidden" style={{ boxShadow: "0 4px 20px rgba(109,40,217,0.30)" }}>
          <Link href="/subscription" onClick={onClose}>
            <motion.div
              className="bg-gradient-to-br from-violet-600 via-indigo-600 to-blue-700 p-3 cursor-pointer relative overflow-hidden"
              whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
            >
              <div className="absolute -top-6 -end-6 w-20 h-20 rounded-full bg-white/10 blur-2xl" />
              <div className="flex items-center gap-2.5 relative">
                <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                  <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
                </div>
                <div>
                  <p className="text-white text-[11px] font-bold leading-tight">{t("sub.upgrade")} → Pro</p>
                  <p className="text-white/55 text-[9px] mt-0.5">{t("sub.p2")}</p>
                </div>
              </div>
            </motion.div>
          </Link>
        </div>
      )}
      {/* User footer */}
      <div className="px-2 pb-3 pt-2 border-t border-white/[0.06] shrink-0">
        {user && (
          <div className="flex items-center gap-2 px-3 py-2 mb-1 rounded-lg bg-white/[0.04]">
            {user.profileImageUrl ? (
              <img src={user.profileImageUrl} className="w-6 h-6 rounded-full ring-1 ring-white/20" alt="" />
            ) : (
              <div className="w-6 h-6 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-[10px] font-bold">
                {(user.firstName?.[0] || user.email?.[0] || "?").toUpperCase()}
              </div>
            )}
            <p className="text-[11px] text-slate-400 truncate flex-1">
              {user.firstName ? `${user.firstName} ${user.lastName ?? ""}`.trim() : user.email}
            </p>
          </div>
        )}
        <motion.button onClick={() => { logout(); onClose(); }} whileTap={{ scale: 0.97 }}
          className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-slate-500 hover:bg-red-500/10 hover:text-red-400 transition-colors text-[12px]">
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          {t("nav.logout")}
        </motion.button>
      </div>
      <QuickImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
}

// ── WhatsApp Technical Support Button (sidebar) ──────────────────────────────
const WA_ICON = (
  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-white">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
  </svg>
);

function WhatsAppSupportButton() {
  const [phone, setPhone] = useState<string | null>(null);

  // Fetch support phone from school info once
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}api/school`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data?.supportPhone) setPhone(data.supportPhone);
      })
      .catch(() => {});
  }, []);

  // Don't show the button if no phone is configured
  if (!phone) return null;

  const message = encodeURIComponent("مرحباً، أحتاج إلى دعم تقني لمنصة دليل الرقمنة 🎓");
  const href = `https://wa.me/${phone.replace(/\D/g, "")}?text=${message}`;

  return (
    <motion.div
      className="mx-2 mb-2"
      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}
    >
      <motion.a
        href={href} target="_blank" rel="noopener noreferrer"
        whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}
        className="relative flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-emerald-600/15 border border-emerald-500/20 hover:bg-emerald-600/25 transition-all overflow-hidden"
      >
        {/* Pulse ring */}
        <motion.span
          className="absolute inset-0 rounded-xl border border-emerald-400/40"
          animate={{ scale: [1, 1.05, 1], opacity: [0.6, 0, 0.6] }}
          transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
        />
        <div className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-[#25D366] relative z-10 shadow-sm shadow-emerald-500/40">
          {WA_ICON}
        </div>
        <div className="flex-1 min-w-0 relative z-10">
          <p className="text-[11px] font-bold leading-tight text-emerald-400">الدعم التقني</p>
          <p className="text-[9px] text-slate-500 mt-0.5">تواصل معنا عبر واتساب</p>
        </div>
        {/* Online dot */}
        <motion.span
          className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 relative z-10"
          animate={{ scale: [1, 1.3, 1] }}
          transition={{ duration: 1.8, repeat: Infinity }}
        />
      </motion.a>
    </motion.div>
  );
}

// ── PWA Install Button (sidebar) ─────────────────────────────────────────────
function PwaInstallButton() {
  const { canInstall, install, justInstalled } = usePwaInstall();
  if (!canInstall && !justInstalled) return null;
  return (
    <motion.div
      className="mx-2 mb-2"
      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }}
    >
      <motion.button
        onClick={install}
        whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}
        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-start transition-all
          ${justInstalled
            ? "bg-emerald-600/20 border border-emerald-500/30"
            : "bg-blue-600/15 border border-blue-500/20 hover:bg-blue-600/25"
          }`}
      >
        <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0
          ${justInstalled ? "bg-emerald-500" : "bg-gradient-to-br from-blue-500 to-indigo-600"}`}>
          <Download className="w-3 h-3 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <p className={`text-[11px] font-bold leading-tight ${justInstalled ? "text-emerald-400" : "text-blue-300"}`}>
            {justInstalled ? "تم التثبيت ✓" : "تثبيت التطبيق"}
          </p>
          <p className="text-[9px] text-slate-500 mt-0.5">
            {justInstalled ? "يمكنك فتحه من سطح المكتب" : "اعمل بدون متصفح"}
          </p>
        </div>
      </motion.button>
    </motion.div>
  );
}

// ── Lang + Theme ──────────────────────────────────────────────────────────────
function LangButtons() {
  const { language, setLanguage } = useLanguage();
  return (
    <div className="flex items-center rounded-lg border bg-muted p-0.5 gap-0.5">
      {(["ar", "fr", "en"] as const).map(lang => (
        <motion.button key={lang} onClick={() => setLanguage(lang)} whileTap={{ scale: 0.92 }}
          className={`px-2 py-1 rounded-md text-xs font-semibold transition-all ${
            language === lang
              ? "bg-gradient-to-r from-blue-500 to-indigo-600 text-white shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}>{lang.toUpperCase()}</motion.button>
      ))}
    </div>
  );
}
function ThemeButton() {
  const { theme, setTheme } = useTheme();
  return (
    <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.92 }}>
      <Button variant="ghost" size="icon" className="h-8 w-8"
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
        <AnimatePresence mode="wait">
          {theme === "dark"
            ? <motion.div key="sun" initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.2 }}><Sun className="h-4 w-4 text-amber-400" /></motion.div>
            : <motion.div key="moon" initial={{ rotate: 90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: -90, opacity: 0 }} transition={{ duration: 0.2 }}><Moon className="h-4 w-4" /></motion.div>}
        </AnimatePresence>
      </Button>
    </motion.div>
  );
}

// ── Top Navigation Bar ────────────────────────────────────────────────────────
interface InboxNotification {
  id: string;
  title: string;
  body: string;
  type: string;
  read: boolean;
  createdAt: string;
  metadata?: { url?: string } | null;
}

// Shared inbox store — one poller feeds the logo dot and the bell.
let inboxItems: InboxNotification[] = [];
let inboxUnread = 0;
const inboxListeners = new Set<() => void>();
let inboxTimer: ReturnType<typeof setInterval> | null = null;
const INBOX_BASE = import.meta.env.BASE_URL;

function emitInbox() { inboxListeners.forEach(l => l()); }

async function refreshInbox() {
  try {
    const res = await fetch(`${INBOX_BASE}api/notifications/inbox`, { credentials: "include" });
    if (res.ok) {
      const body = await res.json();
      inboxItems = body.notifications ?? [];
      inboxUnread = inboxItems.filter((n: InboxNotification) => !n.read).length;
      emitInbox();
    }
  } catch { /* ignore */ }
}

function ensureInboxPolling() {
  if (inboxTimer) return;
  void refreshInbox();
  inboxTimer = setInterval(refreshInbox, 60000);
}

function markInboxRead(id: string) {
  inboxItems = inboxItems.map(n => n.id === id ? { ...n, read: true } : n);
  inboxUnread = inboxItems.filter(n => !n.read).length;
  emitInbox();
  fetch(`${INBOX_BASE}api/notifications/inbox/${encodeURIComponent(id)}/read`, {
    method: "POST", credentials: "include",
  }).catch(() => {});
}

function useInbox() {
  const [, force] = useState(0);
  useEffect(() => {
    ensureInboxPolling();
    const listener = () => force(x => x + 1);
    inboxListeners.add(listener);
    return () => { inboxListeners.delete(listener); };
  }, []);
  return { items: inboxItems, unread: inboxUnread };
}

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const { items, unread } = useInbox();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const markRead = (n: InboxNotification) => {
    if (!n.read) markInboxRead(n.id);
    const target = typeof n.metadata?.url === "string" ? n.metadata.url : "";
    if (target) window.location.href = `${INBOX_BASE}${target.replace(/^\//, "")}`;
  };

  return (
    <div ref={ref} className="relative">
      <motion.button
        whileTap={{ scale: 0.9 }}
        onClick={() => setOpen(o => !o)}
        aria-label="الإشعارات"
        className={`relative flex items-center justify-center w-8 h-8 rounded-lg transition-colors ${
          open ? "bg-blue-50 dark:bg-blue-950/40 text-blue-600" : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
        }`}
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute -top-1 -end-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute end-0 top-10 z-50 w-80 max-h-96 overflow-y-auto rounded-xl border bg-popover shadow-xl"
            dir="rtl"
          >
            <div className="px-3 py-2 border-b text-xs font-bold text-muted-foreground">الإشعارات</div>
            {items.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-muted-foreground">لا إشعارات بعد</p>
            ) : items.slice(0, 20).map(n => (
              <button
                key={n.id}
                onClick={() => markRead(n)}
                className={`w-full text-start px-3 py-2.5 border-b last:border-0 hover:bg-muted/50 transition-colors ${n.read ? "opacity-60" : ""}`}
              >
                <p className="text-xs font-bold flex items-center gap-1.5">
                  {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />}
                  {n.title}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">{n.body}</p>
                <p className="text-[10px] text-muted-foreground/70 mt-1">{new Date(n.createdAt).toLocaleString("ar-DZ")}</p>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface StudentHit { id: string; nomPrenom: string; classe?: string | null; }

function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<StudentHit[]>([]);
  const [navHits, setNavHits] = useState<{ href: string; label: string }[]>([]);
  const [, navigate] = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const BASE = import.meta.env.BASE_URL;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(o => !o);
      } else if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 30); }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (!open) return;
    // Static navigation matches
    const links: { href: string; label: string }[] = [];
    for (const s of SECTIONS) for (const it of s.items) {
      const label = typeof it.labelKey === "string" ? it.labelKey : "";
      if (q && label.toLowerCase().includes(q.toLowerCase())) links.push({ href: it.href, label });
    }
    setNavHits(links.slice(0, 5));
    if (q.length < 2) { setHits([]); return; }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`${BASE}api/students?q=${encodeURIComponent(q)}&limit=6`, { credentials: "include" });
        if (res.ok) {
          const body = await res.json();
          setHits((body.students ?? body ?? []).slice(0, 6));
        }
      } catch { /* ignore */ }
    }, 250);
    return () => clearTimeout(t);
  }, [query, open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-start justify-center pt-[12vh]" onClick={() => setOpen(false)} dir="rtl">
      <div className="w-full max-w-lg bg-popover border rounded-2xl shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 border-b">
          <Search className="w-4 h-4 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && hits[0]) { navigate(`/students?q=${encodeURIComponent(query)}`); setOpen(false); } }}
            placeholder="ابحث عن تلميذ أو صفحة… (Ctrl+K)"
            className="flex-1 h-11 bg-transparent outline-none text-sm"
          />
          <kbd className="text-[10px] text-muted-foreground border rounded px-1.5 py-0.5">ESC</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {navHits.length > 0 && (
            <p className="px-2 pt-1 pb-1 text-[10px] font-bold text-muted-foreground">صفحات</p>
          )}
          {navHits.map(h => (
            <button key={h.href} onClick={() => { navigate(h.href); setOpen(false); }}
              className="w-full text-start px-3 py-2 rounded-lg hover:bg-muted/60 text-sm flex items-center gap-2">
              <Compass className="w-3.5 h-3.5 text-muted-foreground" />{h.label}</button>
          ))}
          {hits.length > 0 && (
            <p className="px-2 pt-2 pb-1 text-[10px] font-bold text-muted-foreground">تلاميذ</p>
          )}
          {hits.map(s => (
            <button key={s.id} onClick={() => { navigate(`/students?q=${encodeURIComponent(s.nomPrenom)}`); setOpen(false); }}
              className="w-full text-start px-3 py-2 rounded-lg hover:bg-muted/60 text-sm flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="font-semibold">{s.nomPrenom}</span>
              {s.classe && <span className="text-[11px] text-muted-foreground">{s.classe}</span>}
            </button>
          ))}
          {query.trim().length >= 2 && hits.length === 0 && navHits.length === 0 && (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground">لا نتائج — Enter للبحث في قائمة التلاميذ</p>
          )}
        </div>
      </div>
    </div>
  );
}

function TopNav() {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const { unread: unreadCount } = useInbox();
  const [loc] = useLocation();
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  const isParent = user?.memberContext?.role === "parent";
  const isStandaloneStaffPlan = user?.subscriptionPlan === "staff"
    && user.subscriptionStatus === "active"
    && subscriptionIsUnexpired(user.subscriptionExpiresAt)
    && !user.memberContext
    && user.role !== "admin";
  const sections = getNavSections(user);
  const groups = buildTopGroups(sections);

  // Auto-open the top-menu group containing the active route
  useEffect(() => {
    const active = groups.find(g => g.items.some(item => isActive(item.href, loc)));
    if (active) setOpenSection(active.id);
  }, [loc]);

  const activeGroup = groups.find(g => g.id === openSection);

  return (
    <>
      {/* Primary nav bar */}
      <motion.header
        className="h-12 border-b bg-background/95 backdrop-blur-xl flex items-center gap-0 px-3 shrink-0 z-30 relative"
        style={{ boxShadow: "0 1px 0 rgba(0,0,0,0.08), 0 2px 8px rgba(0,0,0,0.04)" }}
        initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}
      >
        {/* Logo */}
        <Link href={isParent ? "/my-child" : isStandaloneStaffPlan ? "/upload-grades-ocr" : "/"}>
          <motion.div
            className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted/50 transition-colors cursor-pointer shrink-0 me-2"
            whileTap={{ scale: 0.97 }}
          >
            <motion.div
              className="relative w-7 h-7 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shrink-0"
              style={{ boxShadow: "0 0 12px 2px rgba(79,120,255,0.35)" }}
              whileHover={{ rotate: 8, scale: 1.08 }} transition={{ type: "spring", stiffness: 300 }}
            >
              <BookOpen className="w-3.5 h-3.5 text-white" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -end-1 min-w-[14px] h-3.5 px-0.5 rounded-full bg-red-500 border-2 border-background text-white text-[8px] font-bold flex items-center justify-center leading-none">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </motion.div>
            <span className="font-extrabold text-[13px] bg-gradient-to-r from-blue-500 to-indigo-400 bg-clip-text text-transparent hidden sm:block whitespace-nowrap">
              {t("appName")}
            </span>
          </motion.div>
        </Link>

        {/* Section buttons — scrollable, desktop only */}
        <nav className="hidden lg:flex items-center gap-0.5 overflow-x-auto flex-1 scrollbar-none px-1 min-w-0">
          {groups.map(group => {
            const hasActive = group.items.some(item => isActive(item.href, loc));
            const isOpen = openSection === group.id;
            return (
              <motion.button
                key={group.id}
                onClick={() => setOpenSection(isOpen ? null : group.id)}
                title={t(group.labelKey)}
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all shrink-0 ${
                  isOpen || hasActive
                    ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                }`}
                whileTap={{ scale: 0.96 }}
              >
                <group.icon className={`w-4 h-4 ${hasActive || isOpen ? group.color : ""}`} />
                <span className="hidden xl:inline">{t(group.labelKey)}</span>
                <motion.div animate={{ rotate: isOpen ? 180 : 0 }} transition={{ duration: 0.2 }} className="hidden xl:block">
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </motion.div>
              </motion.button>
            );
          })}
        </nav>

        {/* Right actions */}
        <div className="flex items-center gap-1.5 ms-auto shrink-0">
          {!isParent && (
            <>
              <motion.div whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} className="hidden sm:block">
                <Button
                  size="sm"
                  onClick={() => setImportOpen(true)}
                  className="gap-1.5 h-7 text-xs font-semibold bg-gradient-to-r from-sky-500 to-blue-600 text-white border-0 shadow-sm shadow-sky-500/20 hover:from-sky-600 hover:to-blue-700"
                  data-testid="button-header-import"
                >
                  <Upload className="w-3 h-3" />
                  استيراد
                </Button>
              </motion.div>
              <motion.button
                whileHover={{ scale: 1.07 }} whileTap={{ scale: 0.93 }}
                onClick={() => setAiOpen(o => !o)}
                aria-label="المساعد الذكي"
                className={`flex items-center justify-center w-8 h-8 rounded-lg transition-all ${
                  aiOpen
                    ? "bg-gradient-to-br from-fuchsia-500 to-indigo-600 text-white shadow-sm shadow-fuchsia-500/30"
                    : "text-muted-foreground hover:text-fuchsia-500 hover:bg-fuchsia-500/10"
                }`}
              >
                <Bot className="w-4 h-4" />
              </motion.button>
            </>
          )}
          <NotificationBell />
          <LangButtons />
          <ThemeButton />
          {/* Desktop user avatar + logout */}
          {user && (
            <div className="hidden lg:flex items-center gap-1 ms-1">
              {user.profileImageUrl ? (
                <img src={user.profileImageUrl} className="w-6 h-6 rounded-full ring-1 ring-border" alt="" />
              ) : (
                <div className="w-6 h-6 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-[10px] font-bold text-white shrink-0">
                  {(user.firstName?.[0] || user.email?.[0] || "?").toUpperCase()}
                </div>
              )}
              <motion.button
                onClick={logout}
                whileTap={{ scale: 0.97 }}
                title="تسجيل الخروج"
                className="p-1 rounded text-muted-foreground hover:text-red-500 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </motion.button>
            </div>
          )}
          {/* Mobile hamburger */}
          <motion.button
            onClick={() => setMobileOpen(true)}
            className="lg:hidden flex items-center justify-center w-8 h-8 rounded-lg hover:bg-muted/60 transition-colors"
            whileTap={{ scale: 0.9 }}
          >
            <Menu className="w-4 h-4" />
          </motion.button>
        </div>
        <QuickImportDialog open={importOpen} onOpenChange={setImportOpen} />
      </motion.header>

      {/* Secondary nav — sub-items of open section (desktop) */}
      <AnimatePresence>
        {activeGroup && (
          <motion.div
            key={activeGroup.id}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="hidden lg:block border-b bg-card/70 backdrop-blur shrink-0 z-20 relative overflow-hidden"
          >
            <div className="flex flex-wrap items-center gap-1 px-4 py-2 max-h-24 overflow-y-auto scrollbar-thin">
              {activeGroup.items.map(item => {
                const active = isActive(item.href, loc);
                return (
                  <Link key={item.href} href={item.href}>
                    <motion.div
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer transition-all ${
                        active
                          ? "bg-gradient-to-r from-blue-500/15 to-indigo-500/10 text-blue-700 dark:text-blue-300 font-semibold"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                      }`}
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.96 }}
                    >
                      <item.icon className={`w-3 h-3 shrink-0 ${active ? "text-blue-500" : ""}`} />
                      {t(item.labelKey)}
                      {item.badge && (
                        <span className="text-[9px] px-1 py-0.5 rounded font-bold bg-gradient-to-r from-violet-500 to-purple-600 text-white">
                          {item.badge}
                        </span>
                      )}
                    </motion.div>
                  </Link>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden"
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 260 }}
              className="fixed inset-y-0 start-0 w-64 z-50 lg:hidden shadow-2xl"
            >
              <MobileSidebarContent onClose={() => setMobileOpen(false)} />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* AI Chat Widget */}
      {user?.subscriptionPlan !== "free"
        && subscriptionIsUnexpired(user?.subscriptionExpiresAt)
        && user?.memberContext?.schoolSubscriptionPlan !== "free"
        && !schoolSubscriptionExpired(user) && (
        <AiChatWidget
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          role={user?.memberContext?.role ?? (isStandaloneStaffPlan ? "teacher" : "admin")}
        />
      )}
    </>
  );
}

// ── Coming soon stub ──────────────────────────────────────────────────────────
function ComingSoon({ title }: { title: string }) {
  return (
    <motion.div className="flex flex-col items-center justify-center h-full min-h-[50vh] text-center p-8"
      initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }}>
      <motion.div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-100 to-orange-100 dark:from-amber-950/30 dark:to-orange-950/30 flex items-center justify-center mb-4 shadow-lg"
        animate={{ y: [0, -8, 0] }} transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}>
        <Compass className="w-8 h-8 text-amber-500 opacity-60" />
      </motion.div>
      <h2 className="text-xl font-bold mb-2">{title}</h2>
      <p className="text-muted-foreground text-sm">هذه الصفحة قيد الإنشاء — قريباً</p>
    </motion.div>
  );
}

// ── App layout ────────────────────────────────────────────────────────────────
const GUIDE_SEEN_KEY = "dalil.guide_welcome_seen";

const PROFESSIONS = [
  { value: "director", label: "مدير مؤسسة" },
  { value: "teacher", label: "أستاذ / معلّم" },
  { value: "supervisor", label: "مشرف تربوي" },
  { value: "counselor", label: "مستشار / مرشد" },
  { value: "parent", label: "ولي أمر" },
  { value: "staff", label: "إداري" },
  { value: "other", label: "أخرى" },
];

// Route "/" — teachers/members get a clean feature menu; owners get the dashboard
function HomeRouter() {
  const { user } = useAuth();
  const isMember = !!user?.memberContext && user.memberContext.role !== "parent";
  const isStaffPlan = user?.subscriptionPlan === "staff" && user.subscriptionStatus === "active"
    && !user.memberContext && user.role !== "admin";
  if (isMember || isStaffPlan) return <TeacherHomePage />;
  return <Dashboard />;
}

const GEMINI_KEY_DISMISS_KEY = "dalil.gemini_key_prompt_dismissed";

// Shown on login until the user adds their own Gemini API key (personal).
function GeminiKeyPromptDialog() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<string | null>(null);

  useEffect(() => {
    if (!user || user.role === "admin") return;
    fetch(`${import.meta.env.BASE_URL}api/assistant/settings`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (!d) return;
        setSource(d.geminiKeySource ?? "none");
        if (d.geminiKeySource !== "personal") {
          try { if (!localStorage.getItem(GEMINI_KEY_DISMISS_KEY)) setOpen(true); } catch { setOpen(true); }
        }
      })
      .catch(() => {});
  }, [user]);

  if (!open) return null;

  const dismiss = () => {
    try { localStorage.setItem(GEMINI_KEY_DISMISS_KEY, "1"); } catch { /* ignore */ }
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4"
      style={{ background: "rgba(15,23,42,.55)", backdropFilter: "blur(4px)" }}
      role="dialog" aria-modal="true">
      <motion.div initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl" dir="rtl">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white">
          <Sparkles className="h-7 w-7" />
        </div>
        <h2 className="text-lg font-extrabold text-slate-900 text-center mb-1">فعّل مفاتيح الذكاء الاصطناعي</h2>
        <p className="text-sm text-slate-500 text-center mb-4 leading-6">
          {source === "platform"
            ? "حسابك يعمل بمفتاح المنصة حالياً. أضف مفتاح Gemini الخاص بك لتحصل على حصة مستقلة وأداء أفضل."
            : "أضف مفتاح Gemini API الخاص بك لتفعيل OCR الذكي والمساعد — مجاناً من Google."}
        </p>
        <div className="rounded-xl bg-slate-50 border p-3.5 mb-5 text-xs text-slate-600 space-y-1.5">
          <p className="font-bold text-slate-700">خطوات سريعة:</p>
          <p>1. ادخل <span className="font-mono" dir="ltr">aistudio.google.com</span> بحساب Google</p>
          <p>2. اضغط «Get API key» ثم «Create API key»</p>
          <p>3. انسخ المفتاح (يبدأ بـ <span className="font-mono" dir="ltr">AIza...</span>)</p>
          <p>4. الصقه في الإعدادات ← مفاتيح API</p>
        </div>
        <div className="flex gap-2">
          <Button className="flex-1 font-bold gap-1.5"
            onClick={() => { try { localStorage.setItem(GEMINI_KEY_DISMISS_KEY, "1"); } catch { /* ignore */ } navigate("/settings"); setOpen(false); }}>
            <Settings className="w-4 h-4" /> فتح الإعدادات
          </Button>
          <Button variant="outline" onClick={dismiss}>لاحقاً</Button>
        </div>
      </motion.div>
    </div>
  );
}

const REVIEW_PROMPT_KEY = "dalil.review_prompt_dismissed";

// Shows once when the account is 3+ days old and has no review yet.
function ReviewPromptDialog() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!user || user.role === "admin") return;
    try { if (localStorage.getItem(REVIEW_PROMPT_KEY)) return; } catch { /* ignore */ }
    fetch(`${import.meta.env.BASE_URL}api/reviews/me`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.eligible && !d?.review) setOpen(true); })
      .catch(() => {});
  }, [user]);

  if (!open) return null;

  const dismiss = () => {
    try { localStorage.setItem(REVIEW_PROMPT_KEY, "1"); } catch { /* ignore */ }
    setOpen(false);
  };

  const submit = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}api/reviews`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment: comment.trim(), audience: user?.memberContext?.role === "parent" ? "parent" : user?.memberContext ? "teacher" : "school" }),
      });
      if (res.ok) { setDone(true); setTimeout(dismiss, 1600); }
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4"
      style={{ background: "rgba(15,23,42,.55)", backdropFilter: "blur(4px)" }}
      role="dialog" aria-modal="true">
      <motion.div initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl" dir="rtl">
        {done ? (
          <div className="text-center py-4">
            <div className="text-5xl mb-3">💙</div>
            <h2 className="text-lg font-extrabold text-slate-900">شكراً لرأيك!</h2>
            <p className="text-sm text-slate-500 mt-1">وصلنا تقييمك وسنأخذ ملاحظاتك بعين الاعتبار</p>
          </div>
        ) : (
          <>
            <h2 className="text-lg font-extrabold text-slate-900 mb-1">كيف كانت تجربتك مع المنصة؟</h2>
            <p className="text-sm text-slate-500 mb-4">3 أيام — رأيك بصيغتك يساعدنا نحسّن الخدمة</p>
            <div className="flex justify-center gap-1.5 mb-4" dir="ltr">
              {[1, 2, 3, 4, 5].map(n => (
                <button key={n} onClick={() => setRating(n)} className="p-1">
                  <Star className={`w-8 h-8 ${n <= rating ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} />
                </button>
              ))}
            </div>
            <textarea value={comment} onChange={e => setComment(e.target.value)} rows={4}
              placeholder="اكتب رأيك في المنصة... (ماذا أعجبك؟ ماذا نحتاج نحسّن؟)"
              className="w-full rounded-xl border px-3 py-2 text-sm mb-1 resize-none" />
            <p className={`text-[11px] mb-3 ${comment.trim().length > 0 && comment.trim().length < 10 ? "text-amber-600" : "text-slate-400"}`}>
              {comment.trim().length}/1000 — الحد الأدنى 10 أحرف
            </p>
            <div className="flex gap-2">
              <Button className="flex-1 font-bold" disabled={saving || comment.trim().length < 10} onClick={submit}>
                {saving ? "جارٍ الإرسال..." : "إرسال التقييم"}
              </Button>
              <Button variant="outline" onClick={dismiss}>لاحقاً</Button>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}

function ProfessionDialog() {
  const { user } = useAuth();
  const [choice, setChoice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (!user || user.profession || user.role === "admin") return null;
  const submit = async () => {
    if (!choice) return;
    setSaving(true);
    try {
      await fetch(`${import.meta.env.BASE_URL}api/auth/profession`, {
        method: "PATCH", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profession: choice }),
      });
      window.location.reload();
    } finally { setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4"
      style={{ background: "rgba(15,23,42,.55)", backdropFilter: "blur(4px)" }}
      role="dialog" aria-modal="true">
      <motion.div initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl" dir="rtl">
        <h2 className="text-xl font-extrabold text-slate-900 mb-1">مرحباً {user.firstName ?? ""} 👋</h2>
        <p className="text-sm text-slate-500 mb-5">ما هو عملك / نشاطك؟ helps us tailor your experience</p>
        <div className="grid grid-cols-2 gap-2 mb-5">
          {PROFESSIONS.map(p => (
            <button key={p.value} onClick={() => setChoice(p.value)}
              className={`rounded-xl border-2 px-3 py-3 text-sm font-bold transition ${
                choice === p.value ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:border-blue-300"
              }`}>
              {p.label}
            </button>
          ))}
        </div>
        <Button className="w-full font-bold" disabled={!choice || saving} onClick={submit}>
          {saving ? "جارٍ الحفظ..." : "متابعة"}
        </Button>
      </motion.div>
    </div>
  );
}

function GuideWelcomeDialog() {
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(GUIDE_SEEN_KEY)) setOpen(true);
    } catch { /* storage unavailable */ }
  }, []);

  function close() {
    try { localStorage.setItem(GUIDE_SEEN_KEY, "1"); } catch { /* ignore */ }
    setOpen(false);
  }

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      style={{ background: "rgba(15,23,42,.5)", backdropFilter: "blur(4px)" }}
      role="dialog" aria-modal="true" aria-labelledby="guide-welcome-title"
      onClick={close}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        onClick={e => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-2xl"
        dir="rtl"
      >
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-purple-700 text-white shadow-lg">
          <BookOpen className="h-8 w-8" />
        </div>
        <h2 id="guide-welcome-title" className="text-xl font-extrabold text-slate-900">مرحباً بك في دليل الرقمنة</h2>
        <p className="mt-2 text-sm leading-7 text-slate-600">
          دليل الاستخدام يشرح كل خطوة: إعداد المؤسسة، إضافة التلاميذ، الدرجات، الغيابات، FET، الاختبارات، الإحصاء، والاشتراكات.
        </p>
        <div className="mt-6 flex flex-col gap-2.5">
          <Button
            className="w-full gap-2 bg-gradient-to-l from-violet-600 to-purple-600 font-bold hover:from-violet-700 hover:to-purple-700"
            onClick={() => { close(); navigate("/guide"); }}
          >
            <BookOpen className="h-4 w-4" /> افتح دليل الاستخدام
          </Button>
          <Button variant="outline" className="w-full font-bold" onClick={close}>
            فهمت، لن تظهر مجدداً
          </Button>
        </div>
      </motion.div>
    </div>
  );
}

function GuideHelpButton() {
  const [, navigate] = useLocation();
  return (
    <button
      type="button"
      onClick={() => navigate("/guide")}
      title="دليل الاستخدام"
      aria-label="دليل الاستخدام"
      className="fixed bottom-6 start-6 z-40 w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-lg shadow-blue-500/30 flex items-center justify-center hover:scale-105 transition-transform"
    >
      <BookOpen className="w-5 h-5" />
    </button>
  );
}

function AppLayout() {
  const [loc, navigate] = useLocation();
  const { user } = useAuth();
  const isParent = user?.memberContext?.role === "parent";
  const isStandaloneStaffPlan = user?.subscriptionPlan === "staff"
    && user.subscriptionStatus === "active"
    && subscriptionIsUnexpired(user.subscriptionExpiresAt)
    && !user.memberContext
    && user.role !== "admin";
  const isFreeAccount = hasFreeTierAccess(user);
  useEffect(() => {
    const freePaths = ["/", "/students", "/results", "/subjects", "/import", "/settings", "/account", "/subscription", "/payment-demo"];
    if (isFreeAccount && !freePaths.some(path => path === "/" ? loc === "/" : loc === path || loc.startsWith(`${path}/`))) {
      navigate("/subscription", { replace: true });
    }
  }, [isFreeAccount, loc, navigate]);
  useEffect(() => {
    if (!isStandaloneStaffPlan) return;
    if (loc === "/") {
      navigate("/upload-grades-ocr", { replace: true });
      return;
    }

    const requiredPermission = permissionForAppPath(loc);
    const allowed = requiredPermission
      ? DEFAULT_STAFF_PERMISSIONS.teacher.includes(requiredPermission)
      : ["/settings", "/account", "/subscription"].includes(loc);
    if (!allowed) navigate("/upload-grades-ocr", { replace: true });
  }, [isStandaloneStaffPlan, loc, navigate]);
  useEffect(() => {
    const member = user?.memberContext;
    if (!member || member.role === "parent") return;
    const requiredPermission = permissionForAppPath(loc);
    const allowed = requiredPermission
      ? member.permissions.includes(requiredPermission)
      : ["/settings", "/account", "/subscription"].includes(loc);
    if (!allowed) {
      const firstAllowed = member.permissions[0];
      navigate(firstAllowed ? appPathForPermission(firstAllowed) : "/subscription", { replace: true });
    }
  }, [loc, navigate, user?.memberContext]);
  const inGrace = subscriptionInGrace(user);
  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background">
      {inGrace && (
        <div className="shrink-0 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 px-4 py-2 flex items-center justify-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
          <AlertCircle className="w-3.5 h-3.5" />
          انتهى اشتراكك — لديك مهلة 3 أيام للتجديد قبل توقف الميزات المدفوعة.
          <Link href="/subscription" className="underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-100">جدّد الآن</Link>
        </div>
      )}
      <TopNav />
      <CommandPalette />
      <main className="flex-1 overflow-y-auto bg-dot-grid">
          {isParent ? (
            <Switch key={loc}>
              <Route path="/parent-assistant" component={ParentAssistantPage} />
              <Route path="/subscription" component={SubscriptionPage} />
              <Route component={MyChildPage} />
            </Switch>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <Switch key={loc}>
              <Route path="/"                    component={HomeRouter} />
              <Route path="/students"            component={Students} />
              <Route path="/sms"                 component={SmsPage} />
              <Route path="/whatsapp"            component={WhatsAppPage} />
              <Route path="/results"             component={Results} />
              <Route path="/subjects"            component={SubjectsPage} />
              <Route path="/subject-analysis"    component={SubjectAnalysisPage} />
              <Route path="/exam-results"        component={ExamResultsPage} />
              <Route path="/absences"            component={AbsencesPage} />
              <Route path="/repeaters"           component={RepeatersPage} />
              <Route path="/failed">{() => <RepeatersPage />}</Route>
              <Route path="/orientation-results">{() => SCHOOL_STAGE === "moyen" ? <OrientationResultsPage /> : <NotFound />}</Route>
              <Route path="/transfer-results"    component={TransferResultsPage} />
              <Route path="/councils"            component={CouncilsPage} />
              <Route path="/missing-grades"      component={MissingGradesPage} />
              <Route path="/lesson-plan"         component={LessonPlanPage} />
              <Route path="/bem">{() => SCHOOL_STAGE === "moyen" ? <BEMPage /> : <NotFound />}</Route>
              <Route path="/bac-results">{() => SCHOOL_STAGE === "lycee" ? <BacPage /> : <NotFound />}</Route>
              <Route path="/yearend"             component={YearEnd} />
              <Route path="/yearend/passed"     component={YearEndPassed} />
              <Route path="/yearend/failed"     component={YearEndFailed} />
              <Route path="/yearend/mustarrak"  component={YearEndMustarrak} />
              <Route path="/yearend/recovery"   component={YearEndRecovery} />
              <Route path="/yearend/guides">{() => SCHOOL_STAGE === "moyen" ? <YearEndGuides /> : <NotFound />}</Route>
              <Route path="/yearend/final"      component={YearEndFinal} />
              <Route path="/analytics"           component={AnalyticsPage} />
              <Route path="/reports"             component={ReportsPage} />
              <Route path="/subscription"        component={SubscriptionPage} />
              <Route path="/payment-demo"         component={PaymentDemoPage} />
              <Route path="/admin"               component={AdminPage} />
              <Route path="/preorient/tracking" component={SCHOOL_STAGE === "lycee" ? OrientationWorkflowPage : PreOrientTrackingPage} />
              <Route path="/preorient/first"    component={SCHOOL_STAGE === "lycee" ? OrientationWorkflowPage : PreOrientFirstPage} />
              <Route path="/preorient/wishes"   component={SCHOOL_STAGE === "lycee" ? OrientationWorkflowPage : OrientationWishesPage} />
              <Route path="/preorient/second"   component={SCHOOL_STAGE === "lycee" ? OrientationWorkflowPage : PreOrientSecondPage} />
              <Route path="/preorient/final"    component={SCHOOL_STAGE === "lycee" ? OrientationWorkflowPage : PreOrientFinalPage} />
              <Route path="/preorient/reports"  component={SCHOOL_STAGE === "lycee" ? OrientationWorkflowPage : PreOrientReportsPage} />
              <Route path="/orientation" component={OrientationWorkflowPage} />
              <Route path="/assistant"           component={AssistantPage} />
              <Route path="/pedagogy-center"     component={PedagogyCenterPage} />
              <Route path="/pedagogy"            component={PedagogyCenterPage} />
              <Route path="/import"              component={ImportPage} />
              <Route path="/payment-return" component={PaymentReturnPage} />
              <Route path="/excel-injection"     component={ExcelInjectionPage} />
              <Route path="/archive"            component={ArchivePage} />
              <Route path="/upload-grades-ocr"  component={UploadGradesOcrPage} />
              <Route path="/excel-smart"        component={ExcelSmartPage} />
              <Route path="/agent"               component={AgentSetupPage} />
              <Route path="/settings"            component={SettingsPage} />
              <Route path="/account">{() => <SettingsPage />}</Route>
              <Route path="/members"             component={MembersPage} />
              <Route path="/my-child"            component={MyChildPage} />
              <Route path="/audit-log"           component={AuditLogPage} />
              <Route path="/class-balancer"      component={ClassBalancerPage} />
              <Route path="/timetable"           component={TimetablePage} />
              <Route path="/exams"               component={ExamOperationsPage} />
              <Route path="/exam-reports"        component={ExamReportsPage} />
              <Route path="/fet-rgf"             component={FetRgfPage} />
              <Route path="/census"              component={CensusPage} />
              <Route path="/assessments"         component={AssessmentsPage} />
              <Route path="/guide"               component={GuidePage} />
              <Route path="/announcements"       component={AnnouncementsPage} />
              <Route path="/staff-attendance"    component={StaffAttendancePage} />
              <Route path="/weekly-report"       component={WeeklyReportPage} />
              <Route path="/student-card/:id"    component={StudentCardPage} />
              <Route component={NotFound} />
              </Switch>
            </AnimatePresence>
          )}
      </main>
      {!isParent && <GuideHelpButton />}
      {!isParent && (
        <button
          type="button"
          onClick={() => (window as any).__startAppTour?.()}
          title="الجولة التعريفية"
          aria-label="الجولة التعريفية"
          className="fixed bottom-6 start-20 z-40 w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-lg shadow-violet-500/30 flex items-center justify-center hover:scale-105 transition-transform"
        >
          <Play className="w-5 h-5" />
        </button>
      )}
      <GuideWelcomeDialog />
      <ProfessionDialog />
      <ReviewPromptDialog />
      <GeminiKeyPromptDialog />
      <AppTour />
    </div>
  );
}

// ── Login ─────────────────────────────────────────────────────────────────────
const AUTH_ERROR_MESSAGES: Record<string, string> = {
  config_error: "تعذّر الاتصال بخدمة تسجيل الدخول. يرجى التحقق من إعدادات الخادم والمحاولة لاحقاً.",
  callback_failed: "فشلت عملية تسجيل الدخول. يرجى المحاولة مرة أخرى.",
  db_unavailable: "قاعدة البيانات غير متاحة حالياً. يرجى المحاولة لاحقاً أو التواصل مع المسؤول.",
};

function LoginScreen() {
  const { login } = useAuth();
  const { t } = useLanguage();
  const features = ["login.feature1", "login.feature2", "login.feature3", "login.feature4"] as const;
  const featureIcons = [Users, BarChart3, LayoutDashboard, GraduationCap];
  const [publicStats, setPublicStats] = useState<{ schools: number; students: number; wilayas: number } | null>(null);
  const [publicReviews, setPublicReviews] = useState<Array<{ id: string; rating: number; comment: string; name: string; audience: string; wilaya: string | null }>>([]);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}api/public/stats`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d) setPublicStats(d); })
      .catch(() => {});
    fetch(`${import.meta.env.BASE_URL}api/reviews`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d?.reviews) setPublicReviews(d.reviews.slice(0, 3)); })
      .catch(() => {});
  }, []);

  const authError = new URLSearchParams(window.location.search).get("auth_error");
  const errorMessage = authError ? (AUTH_ERROR_MESSAGES[authError] ?? "حدث خطأ غير متوقع أثناء تسجيل الدخول.") : null;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-12 overflow-hidden relative"
      style={{ background: "radial-gradient(ellipse 120% 80% at 50% -10%, #dbeafe 0%, #ede9fe 35%, #f0f9ff 60%, #f8fafc 100%)" }}>
      {/* Decorative blobs */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <motion.div className="absolute -top-40 -end-20 w-[600px] h-[600px] rounded-full bg-blue-400/20 blur-[100px]"
          animate={{ scale: [1, 1.12, 1], rotate: [0, 10, 0] }} transition={{ duration: 9, repeat: Infinity }} />
        <motion.div className="absolute -bottom-40 -start-20 w-[600px] h-[600px] rounded-full bg-violet-400/18 blur-[100px]"
          animate={{ scale: [1, 1.18, 1], rotate: [0, -10, 0] }} transition={{ duration: 11, repeat: Infinity, delay: 2 }} />
        <motion.div className="absolute top-1/4 start-1/4 w-80 h-80 rounded-full bg-sky-300/15 blur-[80px]"
          animate={{ scale: [1, 1.25, 1] }} transition={{ duration: 7, repeat: Infinity, delay: 1 }} />
        <motion.div className="absolute bottom-1/4 end-1/4 w-64 h-64 rounded-full bg-fuchsia-300/14 blur-[80px]"
          animate={{ scale: [1, 1.35, 1] }} transition={{ duration: 8, repeat: Infinity, delay: 3 }} />
        {/* Subtle grid overlay */}
        <div className="absolute inset-0 bg-dot-grid opacity-40" />
      </div>

      <motion.div className="text-center max-w-xl mx-auto relative z-10">
        {/* Auth error banner */}
        {errorMessage && (
          <motion.div
            className="mb-6 flex items-start gap-3 px-5 py-4 rounded-2xl text-sm text-red-700 dark:text-red-300 text-start"
            style={{
              background: "rgba(254,226,226,0.85)",
              border: "1px solid rgba(252,165,165,0.6)",
              boxShadow: "0 4px 20px rgba(239,68,68,0.10)",
              backdropFilter: "blur(8px)",
            }}
            initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-500" />
            <span className="leading-relaxed font-medium">{errorMessage}</span>
          </motion.div>
        )}

        {/* Brand pill */}
        <motion.div
          className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full text-blue-700 dark:text-blue-300 text-sm font-bold mb-8 backdrop-blur-md"
          style={{
            background: "rgba(255,255,255,0.65)",
            border: "1px solid rgba(147,197,253,0.5)",
            boxShadow: "0 4px 24px rgba(59,130,246,0.14), 0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.9)",
          }}
          initial={{ opacity: 0, y: -20, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5, type: "spring", stiffness: 260 }}
        >
          <motion.div
            animate={{ rotate: [0, -10, 10, 0] }}
            transition={{ duration: 2.5, repeat: Infinity, repeatDelay: 4 }}
            className="w-6 h-6 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center"
            style={{ boxShadow: "0 4px 12px rgba(79,120,255,0.45)" }}
          >
            <BookOpen className="w-3.5 h-3.5 text-white" />
          </motion.div>
          {t("appName")}
        </motion.div>

        <motion.h1
          className="text-4xl md:text-5xl font-black tracking-tight bg-gradient-to-br from-foreground via-foreground to-foreground/70 bg-clip-text text-transparent mb-4 leading-tight"
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }}
        >
          {t("login.hero")}
        </motion.h1>
        <motion.p
          className="text-lg text-muted-foreground mb-6"
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.18 }}
        >
          {t("login.subtitle")}
        </motion.p>

        {/* Public stats — social proof */}
        {publicStats && publicStats.schools > 0 && (
          <motion.div
            className="flex flex-wrap items-center justify-center gap-3 mb-8"
            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.22 }}
          >
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold text-emerald-700 dark:text-emerald-300 backdrop-blur-md"
              style={{
                background: "rgba(236,253,245,0.75)",
                border: "1px solid rgba(110,231,183,0.5)",
                boxShadow: "0 4px 16px rgba(16,185,129,0.12)",
              }}>
              <School className="w-4 h-4" />
              +{publicStats.schools} مؤسسة سجّلت في المنصة
            </div>
            <div className="inline-flex items-center gap-4 px-4 py-2 rounded-full text-xs font-semibold text-muted-foreground backdrop-blur-md"
              style={{
                background: "rgba(255,255,255,0.55)",
                border: "1px solid rgba(147,197,253,0.4)",
              }}>
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-blue-500" />
                +{publicStats.students.toLocaleString("ar-DZ")} تلميذ
              </span>
              {publicStats.wilayas > 0 && (
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-violet-500" />
                  {publicStats.wilayas} ولاية
                </span>
              )}
            </div>
          </motion.div>
        )}

        {/* Feature cards */}
        <div className="grid grid-cols-2 gap-3 max-w-md mx-auto mb-10">
          {features.map((k, i) => {
            const Icon = featureIcons[i];
            const gradients = [
              "from-blue-500 to-indigo-600",
              "from-violet-500 to-purple-600",
              "from-cyan-500 to-blue-600",
              "from-emerald-500 to-teal-600",
            ];
            const glows = [
              "rgba(59,130,246,0.18)",
              "rgba(139,92,246,0.18)",
              "rgba(6,182,212,0.18)",
              "rgba(16,185,129,0.18)",
            ];
            return (
              <motion.div key={k}
                initial={{ opacity: 0, y: 20, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ delay: 0.25 + i * 0.07, type: "spring", stiffness: 260 }}
                whileHover={{ y: -5, scale: 1.04 }}
                className="flex items-center gap-3 p-4 rounded-2xl backdrop-blur-md border border-white/60 text-sm text-foreground transition-all cursor-default"
                style={{
                  background: "rgba(255,255,255,0.60)",
                  boxShadow: `0 4px 20px ${glows[i]}, 0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.9)`,
                }}
              >
                <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${gradients[i]} flex items-center justify-center shrink-0`}
                  style={{ boxShadow: `0 4px 12px ${glows[i]}, 0 2px 4px rgba(0,0,0,0.15)` }}>
                  <Icon className="w-4 h-4 text-white" />
                </div>
                <span className="font-semibold text-foreground/85">{t(k)}</span>
              </motion.div>
            );
          })}
        </div>

        {/* Reviews — real user testimonials, moderated by admin */}
        {publicReviews.length > 0 && (
        <div className="max-w-3xl mx-auto mb-10">
          <motion.p
            className="text-xs font-bold text-muted-foreground/80 mb-3 text-center"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45 }}
          >
            ماذا يقول مستخدمو المنصة؟
          </motion.p>
          <div className="grid gap-3 sm:grid-cols-3">
            {publicReviews.map((review, i) => (
              <motion.figure
                key={review.name}
                initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 + i * 0.08, type: "spring", stiffness: 260 }}
                whileHover={{ y: -4 }}
                className="flex flex-col rounded-2xl backdrop-blur-md border border-white/60 p-4 text-start"
                style={{
                  background: "rgba(255,255,255,0.60)",
                  boxShadow: "0 4px 20px rgba(59,130,246,0.08), 0 1px 3px rgba(0,0,0,0.05), inset 0 1px 0 rgba(255,255,255,0.9)",
                }}
              >
                <div className="flex items-center gap-0.5 mb-2" dir="ltr">
                  {Array.from({ length: review.rating }).map((_, s) => (
                    <Star key={s} className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  ))}
                </div>
                <blockquote className="text-[13px] leading-relaxed text-foreground/80 flex-1">
                  "{review.comment}"
                </blockquote>
                <figcaption className="mt-3 flex items-center gap-2.5 border-t border-slate-200/60 dark:border-white/10 pt-3">
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                    {review.name.split(" ").slice(-1)[0]?.[0] ?? "؟"}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground truncate">{review.name}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{review.audience}{review.wilaya ? ` · ${review.wilaya}` : ""}</p>
                  </div>
                </figcaption>
              </motion.figure>
            ))}
          </div>
        </div>
        )}

        {/* CTA */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55 }}>
          <motion.div
            whileHover={{ scale: 1.05, y: -3 }} whileTap={{ scale: 0.97 }}
            transition={{ type: "spring", stiffness: 300, damping: 20 }}
          >
            <Button size="lg"
              className="px-14 py-6 text-base font-extrabold rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-700 hover:via-indigo-700 hover:to-violet-700 text-white shadow-2xl shadow-blue-500/30 border-0 tracking-wide"
              onClick={login}
            >
              {t("login.cta")}
            </Button>
          </motion.div>
          <motion.p className="text-xs text-muted-foreground mt-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }}>
            تسجيل الدخول عبر حساب Google • آمن ومشفر
          </motion.p>
          <motion.p className="text-[11px] text-muted-foreground/70 mt-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }}>
            باقات مرنة: ولي الأمر مجاني • الأستاذ 500 دج/سنة • المؤسسة من 1000 دج/سنة
          </motion.p>
        </motion.div>
      </motion.div>
    </div>
  );
}

// Records page views for the admin activity dashboard (throttled server-side).
function PageTracker() {
  const { isAuthenticated } = useAuth();
  const [loc] = useLocation();
  const lastPath = useRef("");
  useEffect(() => {
    if (!isAuthenticated) return;
    const path = loc.split("?")[0];
    if (!path || path === lastPath.current) return;
    lastPath.current = path;
    fetch(`${import.meta.env.BASE_URL}api/track/page`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    }).catch(() => { /* analytics is best-effort */ });
  }, [loc, isAuthenticated]);
  return null;
}

// ── Auth gate ─────────────────────────────────────────────────────────────────
function AuthGate() {
  const { user, isAuthenticated, isLoading, loadError, retry } = useAuth();
  const [loc] = useLocation();
  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center">
      <motion.div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full"
        animate={{ rotate: 360 }} transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }} />
    </div>
  );
  if (loadError) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-4 text-center" role="alert">
      <AlertCircle className="h-10 w-10 text-destructive" />
      <h1 className="text-xl font-bold">تعذر التحقق من تسجيل الدخول</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        تعذّر الاتصال بخدمة المصادقة. تحقق من اتصالك ثم أعد المحاولة.
      </p>
      <Button onClick={retry}>إعادة المحاولة</Button>
    </div>
  );

  // Teachers are covered by the school's subscription. Parent access is a
  // separate service paid by the parent account.
  const isTeacherMember = user?.memberContext?.role === "teacher";
  const isFreePlan = user?.subscriptionPlan === "free" && user.subscriptionStatus === "active";
  const ownSubscriptionActive = user?.subscriptionStatus === "active"
    && subscriptionIsUnexpired(user.subscriptionExpiresAt);
  const schoolSubscriptionActive = user?.memberContext?.schoolSubscriptionStatus === "active"
    && subscriptionIsUnexpired(user.memberContext.schoolSubscriptionExpiresAt);
  const isFreeAccount = hasFreeTierAccess(user);
  const isSubscribed = ownSubscriptionActive || schoolSubscriptionActive || isTeacherMember || isFreePlan || isFreeAccount;

    return (
    <AnimatePresence mode="wait">
      {!isAuthenticated
        ? <motion.div key="login" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}><LoginScreen /></motion.div>
        : loc === "/payment-demo"
          ? <motion.div key="payment-demo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}><PaymentDemoPage /></motion.div>
        : loc === "/payment-return"
          ? <motion.div key="payment-return" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}><PaymentReturnPage /></motion.div>
        : loc === "/paywall"
          ? <motion.div key="paywall-page" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}><PaywallScreen /></motion.div>
        : !isSubscribed
          ? <motion.div key="paywall" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}><PaywallScreen /></motion.div>
          : <motion.div key="app" className="h-screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}><PageTracker /><AppLayout /></motion.div>
      }
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <ThemeProvider defaultTheme="light" storageKey="ui-theme">
      <LanguageProvider defaultLang="ar">
        {/* Public routes — no auth required */}
        <Switch>
          <Route path="/parent-register" component={ParentRegisterPage} />
          <Route path="/invite/:token" component={InvitePage} />
          <Route>
            <AuthGate />
          </Route>
        </Switch>
        <Toaster />
        <PwaInstallPromptLazy />
      </LanguageProvider>
    </ThemeProvider>
  );
}
// Lazy-load so it never blocks the main bundle
import { lazy, Suspense } from "react";
const _PwaPrompt = lazy(() =>
  import("@/components/pwa-install-prompt").then(m => ({ default: m.PwaInstallPrompt }))
);
function PwaInstallPromptLazy() {
  return (
    <Suspense fallback={null}>
      <_PwaPrompt />
    </Suspense>
  );
}
