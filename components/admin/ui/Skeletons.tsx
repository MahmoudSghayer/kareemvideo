// What the dashboard shows between screens, shaped like the screen that is coming. Each
// loading.tsx picks one. Static markup, server only: no owner data, no words but "Loading…".
//
//   export default function Loading() { return <MediaSkeleton />; }
//
// The boxes copy the classes of the real header and first panel, so nothing moves when the
// screen replaces them. Change a screen's header or first block and change it here too.
import type { ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import { Skeleton } from "./Feedback";

const times = <T,>(count: number, render: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => render(i));

function Frame({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="ka-loading">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className="flex flex-col gap-7">
        {children}
      </div>
    </div>
  );
}

/** A line of text: a box as tall as the real line, with a thinner bar inside. */
function Line({ box, bar }: { box: string; bar: string }) {
  return (
    <span className={cx("flex max-w-full flex-none items-center", box)}>
      <Skeleton className={cx("max-w-full", bar)} />
    </span>
  );
}

function Card({ className, children }: { className?: string; children?: ReactNode }) {
  return <div className={cx("ka-panel ka-load-card flex min-w-0 flex-col", className)}>{children}</div>;
}

/** The mono eyebrow and display title inside a panel. */
function CardHead() {
  return (
    <div className="flex flex-col gap-2">
      <Line box="h-[17px]" bar="h-2 w-24" />
      <Line box="h-7" bar="h-5 w-48" />
    </div>
  );
}

const Pill = ({ className }: { className: string }) => <Skeleton className={cx("flex-none", className)} />;
const Primary = ({ className }: { className: string }) => <Skeleton className={cx("ka-load-cta flex-none", className)} />;

function Header({
  title,
  back = false,
  description = 1,
  actions,
  mobileAction = false,
}: {
  /** Width of the title bar. */
  title: string;
  back?: boolean;
  description?: 0 | 1 | 2;
  actions?: ReactNode;
  mobileAction?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div className="flex min-w-0 flex-col gap-2.5 max-lg:-mt-[72px] max-lg:min-h-11 max-lg:w-full max-lg:flex-col-reverse max-lg:items-center max-lg:justify-center max-lg:gap-1 max-lg:px-14">
          {back && <Line box="h-9 max-lg:hidden" bar="h-2.5 w-20" />}
          <Line box="h-[16.5px] max-lg:h-[15px]" bar="h-2 w-40" />
          <Line box="h-7 lg:h-[58.8px]" bar={cx("ka-load-title h-6 lg:h-11", title)} />
          {description > 0 && (
            <div className="flex w-[480px] max-w-full flex-col max-lg:hidden">
              <Line box="h-6" bar="h-2.5 w-full" />
              {description === 2 && <Line box="h-6" bar="h-2.5 w-3/5" />}
            </div>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
      {back && <Line box="h-11 lg:hidden" bar="h-2.5 w-24" />}
      {mobileAction && <Skeleton className="ka-load-cta !absolute right-4 top-4 h-11 w-11 lg:!hidden" />}
    </div>
  );
}

/** Search, the status filter and the selects: a pill on desktop, loose chips on a phone. */
function Segments({ className, count = 4 }: { className: string; count?: number }) {
  return (
    <div className={cx("flex max-w-full gap-2 overflow-hidden lg:h-[46px] lg:items-center lg:gap-1 lg:rounded-full lg:border lg:border-white/[.1] lg:bg-white/[.03] lg:p-1", className)}>
      {times(count, (i) => (
        <Pill key={i} className={cx("h-11 lg:h-9 lg:flex-1", i === 0 ? "w-16 lg:!opacity-100" : "w-20 lg:opacity-50")} />
      ))}
    </div>
  );
}

const SectionRule = () => (
  <div className="flex h-[17px] items-center gap-4">
    <Skeleton className="h-2 w-56 max-w-[60%]" />
    <span className="h-px flex-1 bg-gradient-to-r from-orange/25 via-teal/15 to-transparent" />
  </div>
);

export function OverviewSkeleton() {
  return (
    <Frame>
      <Header
        title="w-32 lg:w-52"
        actions={
          <>
            <Primary className="h-[46px] w-[130px]" />
            <Pill className="h-[46px] w-[173px]" />
            <Pill className="h-[46px] w-[169px]" />
          </>
        }
      />
      <Card className="gap-4 py-4">
        <div className="mx-6 h-2" />
        <div className="grid grid-cols-2 gap-y-4 px-2 sm:grid-cols-3 xl:grid-cols-6">
          {times(6, (i) => (
            <div key={i} className="flex h-[123px] flex-col gap-1.5 px-4 py-1 sm:px-5 xl:h-[131px]">
              <Line box="h-[17px]" bar="h-2 w-16" />
              <Line box="h-[52px] xl:h-[60px]" bar="h-10 w-14 !rounded-2xl" />
              <Line box="h-5" bar="h-2 w-24" />
            </div>
          ))}
        </div>
        <div className="mx-6 h-2" />
      </Card>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)]">
        <Card className="h-[590px] gap-5 p-5 sm:p-8">
          <CardHead />
          <span className="ka-load-ring mx-auto my-5 h-52 w-52 flex-none rounded-full" />
          {times(3, (i) => (
            <Line key={i} box="h-6" bar="h-2.5 w-full" />
          ))}
        </Card>
        <Card className="h-[590px] gap-5 p-5 sm:p-8">
          <CardHead />
          <Skeleton className="ka-load-soft min-h-0 flex-1 !rounded-3xl" />
        </Card>
      </div>
    </Frame>
  );
}

/** Featured Cuts: toolbar, the two wide featured cards, then rows. */
export function CutsSkeleton() {
  return (
    <Frame>
      <Header title="w-48 lg:w-[400px]" mobileAction actions={<Pill className="h-9 w-[129px] max-lg:hidden" />} />
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-[200px] flex-1">
          <Pill className="h-12 w-full max-w-full lg:max-w-[237px]" />
        </div>
        <Segments className="max-lg:w-full lg:w-[344px]" />
        <Pill className="h-12 w-[182px] max-lg:hidden" />
        <Pill className="h-11 w-[111px] max-lg:hidden" />
        <Primary className="h-[46px] w-[166px] max-lg:hidden" />
      </div>
      <div className="flex flex-col gap-3.5">
        {/* The section labels are hidden below the desktop layout. */}
        <div className="max-lg:hidden">
          <SectionRule />
        </div>
        {times(4, (i) => (
          <Card key={i} className="h-[200px] justify-end gap-4 p-3 lg:h-[194px] lg:flex-row lg:items-center lg:justify-start lg:gap-6 lg:p-4">
            <Skeleton className="ka-load-soft hidden h-full w-[195px] !rounded-2xl lg:block" />
            <div className="flex flex-col gap-2.5 p-2 lg:p-0">
              <Line box="h-6" bar="h-5 w-24" />
              <Line box="h-8" bar="h-6 w-60" />
              <Line box="h-4" bar="h-2 w-40" />
            </div>
          </Card>
        ))}
      </div>
    </Frame>
  );
}

export function DownloadsSkeleton() {
  return (
    <Frame>
      <Header
        title="w-40 lg:w-72"
        mobileAction
        actions={
          <span className="flex gap-2.5 max-lg:hidden">
            <Pill className="h-[46px] w-[160px]" />
            <Primary className="h-[46px] w-[170px]" />
          </span>
        }
      />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <Pill className="h-12 w-full" />
        </div>
        <Segments className="lg:w-[448px]" />
        <Pill className="h-12 w-full lg:w-[187px]" />
      </div>
      <SectionRule />
      <Card className="overflow-hidden">
        {times(5, (i) => (
          <div key={i} className="flex h-[176px] items-center gap-4 border-b border-white/[.07] px-4 last:border-0 lg:h-32 lg:gap-6 lg:px-6">
            <Skeleton className="ka-load-soft h-14 w-[84px] flex-none !rounded-2xl sm:h-[78px] sm:w-[124px]" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Line box="h-6" bar="h-4 w-52" />
              <Line box="h-4" bar="h-2.5 w-72" />
              <Line box="h-6" bar="h-5 w-32" />
            </div>
          </div>
        ))}
      </Card>
    </Frame>
  );
}

/** Categories and Services: one list of drag-to-reorder rows. */
export function RowsSkeleton({ kind }: { kind: "categories" | "services" }) {
  const categories = kind === "categories";
  return (
    <Frame>
      <Header
        title={categories ? "w-44 lg:w-72" : "w-36 lg:w-56"}
        description={categories ? 2 : 1}
        actions={<Primary className={cx("h-[46px]", categories ? "w-[167px]" : "w-[157px]")} />}
      />
      {categories && (
        <div className="flex gap-2 lg:h-[46px] lg:w-[263px] lg:items-center lg:gap-1 lg:rounded-full lg:border lg:border-white/[.1] lg:bg-white/[.03] lg:p-1">
          <Pill className="h-11 w-[134px] lg:h-9" />
          <Pill className="h-11 w-[117px] opacity-50 lg:h-9" />
        </div>
      )}
      <div className="flex flex-col gap-3">
        {times(categories ? 7 : 5, (i) => (
          <Card key={i} className={cx("justify-center gap-2.5 px-12 lg:px-14", categories ? "h-[133px] lg:h-[81px]" : cx("lg:h-[162px]", i ? "h-[177px]" : "h-[200px] lg:!h-[185px]"))}>
            <Line box="h-6" bar="h-4 w-44" />
            <Line box="h-4" bar={categories ? "h-2 w-32" : "h-2.5 w-3/5"} />
            {!categories && <Line box="h-10" bar="h-6 w-28" />}
          </Card>
        ))}
      </div>
    </Frame>
  );
}

/** Videos and Images: toolbar and a grid of 16:9 cards. */
export function MediaSkeleton() {
  return (
    <Frame>
      <Header title="w-32 lg:w-52" actions={<Primary className="h-[46px] w-[172px]" />} />
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-[200px] flex-1">
          <Pill className="h-12 w-full" />
        </div>
        <Segments className="max-sm:w-full lg:w-[331px]" />
        <Pill className="h-12 w-[189px] lg:w-[182px]" />
        <Pill className="h-11 w-[111px]" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {times(6, (i) => (
          <Card key={i} className="gap-3 p-3">
            <Skeleton className="ka-load-soft aspect-video w-full !rounded-2xl" />
            <div className="flex flex-col gap-1">
              <Line box="h-7" bar="h-4 w-3/5" />
              <Line box="h-[17px]" bar="h-2 w-2/5" />
            </div>
            <Line box="h-[45px] border-t border-white/[.07]" bar="h-3 w-full opacity-60" />
          </Card>
        ))}
      </div>
    </Frame>
  );
}

export function ClientsSkeleton() {
  return (
    <Frame>
      <Header title="w-32 lg:w-48" actions={<Primary className="h-[46px] w-[145px]" />} />
      <Card className="!rounded-[30px] p-3 sm:p-5">
        <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-4">
          {times(8, (i) => (
            <Card key={i} className="h-[280px] items-center justify-center gap-4 p-3 lg:h-[259px]">
              <Skeleton className="ka-load-soft h-20 w-24 !rounded-3xl" />
              <Line box="h-5" bar="h-3 w-24" />
              <Line box="h-4" bar="h-2 w-20" />
              <Line box="h-6" bar="h-5 w-28" />
            </Card>
          ))}
        </div>
      </Card>
    </Frame>
  );
}

export function FilesSkeleton() {
  return (
    <Frame>
      <Header title="w-24 lg:w-32" description={2} />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card className="h-[183px] justify-center gap-4 p-5 sm:p-8">
          <Line box="h-[52px]" bar="h-10 w-48 !rounded-2xl" />
          <Skeleton className="ka-load-cta h-3 w-full" />
          <Line box="h-5" bar="h-2.5 w-3/4" />
        </Card>
        <Card className="h-[358px] gap-5 p-5 sm:p-8 lg:h-[360px]">
          <CardHead />
          {times(3, (i) => (
            <Line key={i} box="h-10 border-t border-white/[.07] pt-3" bar="h-2.5 w-2/3" />
          ))}
        </Card>
      </div>
      <div className="flex flex-col gap-3">
        <Pill className="h-12 w-full" />
        <div className="flex flex-wrap items-center gap-3">
          <Segments count={3} className="lg:w-[215px]" />
          <Pill className="h-12 w-36" />
          <Pill className="h-12 w-[189px]" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        {times(8, (i) => (
          <Card key={i} className="h-[302px] gap-3 p-2.5">
            <Skeleton className="ka-load-soft h-[148px] w-full flex-none !rounded-2xl" />
            <Line box="h-5" bar="h-3 w-3/4" />
            <Line box="h-4" bar="h-2 w-1/2" />
          </Card>
        ))}
      </div>
    </Frame>
  );
}

const Field = ({ tall = false }: { tall?: boolean }) => (
  <div className="flex flex-col gap-2">
    <Line box="h-5" bar="h-2 w-24" />
    <Skeleton className={cx("ka-load-soft w-full !rounded-2xl", tall ? "h-28" : "h-12")} />
  </div>
);

/** The cut and download editors: form panels with the publish column beside them. */
export function EditorSkeleton({ kind }: { kind: "cut" | "new-cut" | "download" }) {
  return (
    <Frame>
      <Header
        back
        title={kind === "new-cut" ? "w-40 lg:w-52" : "w-56 lg:w-[420px]"}
        description={kind === "new-cut" ? 0 : 1}
        actions={<Pill className="h-6 w-[72px]" />}
      />
      <div className="grid items-start gap-6 max-xl:pb-16 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card className="gap-5 p-5 sm:p-8">
            <CardHead />
            {kind === "download" ? (
              <>
                <Field />
                <Field />
                <Field tall />
              </>
            ) : (
              <>
                <Skeleton className="ka-load-soft h-[200px] w-full !rounded-3xl" />
                <Field />
              </>
            )}
          </Card>
          <Card className="gap-5 p-5 sm:p-8">
            <CardHead />
            <Field />
            <Field tall />
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="h-[220px] gap-4 p-5 max-xl:order-last sm:p-6">
            <Line box="h-6" bar="h-2 w-20" />
            <Line box="h-5" bar="h-2.5 w-full" />
            <Line box="h-5" bar="h-2.5 w-2/3" />
            <div className="mt-auto flex gap-2.5 max-xl:hidden">
              <Pill className="h-[46px] grow basis-0" />
              <Primary className="h-[46px] grow basis-0" />
            </div>
          </Card>
          <Card className="h-[220px] gap-4 p-5">
            <Line box="h-5" bar="h-2 w-24" />
            <Skeleton className="ka-load-soft w-full flex-1 !rounded-2xl" />
          </Card>
        </div>
      </div>
      {/* Where the editor's ActionBar will be below the two-column layout. */}
      <div className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 lg:left-[280px] lg:px-10 xl:hidden">
        <div className="ka-panel flex items-center gap-2 !rounded-[26px] py-2 pl-4 pr-2 shadow-panel">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-6 w-16" />
          </div>
          <Pill className="h-[46px] w-28" />
          <Primary className="h-[46px] w-32" />
        </div>
      </div>
    </Frame>
  );
}

export function NewDownloadSkeleton() {
  return (
    <Frame>
      <Header back title="w-48 lg:w-72" description={0} />
      <Card className="ka-panel-accent h-[410px] max-w-[620px] gap-5 p-5 sm:p-8 lg:h-[416px]">
        <CardHead />
        <Field />
        <Field />
        <Line box="h-5" bar="h-2.5 w-4/5" />
        <Primary className="h-[46px] w-36" />
      </Card>
    </Frame>
  );
}

export function ReviewsSkeleton() {
  return (
    <Frame>
      <Header title="w-36 lg:w-52" />
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex h-[45px] items-center gap-6 overflow-hidden border-b border-white/[.08]">
          {["w-20", "w-24", "w-16", "w-10"].map((width, i) => (
            <Skeleton key={i} className={cx("h-2.5 flex-none", width, i === 0 && "ka-load-cta")} />
          ))}
        </div>
        <div className="flex flex-col gap-3">
          {times(3, (i) => (
            <Card key={i} className="h-[210px] justify-center gap-3 px-12 lg:px-16">
              <Line box="h-6" bar="h-4 w-40" />
              <Line box="h-6" bar="h-2.5 w-4/5" />
              <Line box="h-4" bar="h-2 w-48" />
              <Line box="h-11" bar="h-7 w-56" />
            </Card>
          ))}
        </div>
      </div>
    </Frame>
  );
}

export function SettingsSkeleton() {
  return (
    <Frame>
      <Header title="w-40 lg:w-80" />
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex h-[45px] items-center gap-6 overflow-hidden border-b border-white/[.08]">
          {["w-14", "w-9", "w-24", "w-14", "w-9", "w-10", "w-16", "w-14"].map((width, i) => (
            <Skeleton key={i} className={cx("h-2.5 flex-none", width, i === 0 && "ka-load-cta")} />
          ))}
        </div>
        {times(2, (i) => (
          <Card key={i} className="gap-5 p-5 sm:p-8">
            <CardHead />
            <Line box="h-11" bar="h-3 w-2/5" />
            <Field />
            <Line box="h-11" bar="h-3 w-1/2" />
          </Card>
        ))}
      </div>
    </Frame>
  );
}

export function SecuritySkeleton() {
  return (
    <Frame>
      <Header title="w-36 lg:w-56" description={2} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Card className="gap-5 p-5 sm:p-8">
          <CardHead />
          <Field />
          <Field />
          <Field />
          <div className="grid gap-2 sm:grid-cols-2">
            {times(6, (i) => (
              <Line key={i} box="h-5" bar="h-2.5 w-4/5" />
            ))}
          </div>
          <Primary className="h-[46px] w-44" />
        </Card>
        <Card className="gap-5 p-5 sm:p-8">
          <CardHead />
          {times(7, (i) => (
            <div key={i} className="flex items-center gap-3 border-t border-white/[.07] pt-4">
              <Skeleton className="h-9 w-9 flex-none" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Line box="h-5" bar="h-3 w-32" />
                <Line box="h-4" bar="h-2 w-44" />
              </div>
              <Skeleton className="h-2.5 w-14 flex-none" />
            </div>
          ))}
        </Card>
      </div>
    </Frame>
  );
}
