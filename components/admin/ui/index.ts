// The dashboard UI kit. Import from "@/components/admin/ui".
export { Badge, Dot, StatusPill, type Status, type Tone } from "./Badge";
export { Button, buttonClass, type ButtonProps, type ButtonSize, type ButtonVariant } from "./Button";
export { BulkBar, EditorLayout, Notice, SwatchPicker, type BulkAction } from "./Composite";
export { ConfirmProvider, useConfirm, type ConfirmOptions } from "./ConfirmDialog";
export { CopyButton, RelativeTime, StatTile } from "./Data";
export { Dialog, Drawer } from "./Dialog";
export { EmptyState, ErrorNote, ListSkeleton, ProgressBar, Skeleton } from "./Feedback";
export { Field, useFieldProps } from "./Field";
export { IconButton } from "./IconButton";
export { Input, PasswordInput, Select, Textarea, type SelectOption } from "./Input";
export { DropdownMenu, Tooltip, type MenuItem } from "./Menu";
export { MultiUploadField } from "./MultiUploadField";
export { PageHeader } from "./PageHeader";
export { Panel, SectionLabel } from "./Panel";
export { SegmentedControl, type Segment } from "./SegmentedControl";
export { SortableGrid, SortableList, type SortableRenderContext } from "./SortableList";
export {
  ClientsSkeleton,
  CutsSkeleton,
  DownloadsSkeleton,
  EditorSkeleton,
  FilesSkeleton,
  MediaSkeleton,
  NewDownloadSkeleton,
  OverviewSkeleton,
  ReviewsSkeleton,
  RowsSkeleton,
  SecuritySkeleton,
  SettingsSkeleton,
} from "./Skeletons";
export { Spinner } from "./Spinner";
export { Tabs, type TabItem } from "./Tabs";
export { TagInput } from "./TagInput";
export { ToastProvider, useToast } from "./Toast";
export { Checkbox, Switch } from "./Toggle";
export { UploadField, type UploadFieldHandle } from "./UploadField";
export { UploadLimitsProvider, useUploadLimits } from "./UploadLimits";
export { useUnsavedChangesGuard } from "./use-unsaved-changes";
export { useSessionUploads, type SessionUploads } from "@/lib/admin/session-uploads";
export { Icon, type IconName } from "../icons";
