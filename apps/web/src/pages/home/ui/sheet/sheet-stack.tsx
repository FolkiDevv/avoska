import { useStatusBar } from "../../lib/status-bar";
import { useScreens } from "../../model/home-context";
import { useScreensState, type View } from "../../model/screens";
import { AddSheet } from "../add/add-sheet";
import { DepartmentOfSheet } from "../departments/department-of-sheet";
import { DepartmentSheet } from "../departments/department-sheet";
import { DepartmentsSheet } from "../departments/departments-sheet";
import { DisconnectSheet, ExcludeSheet, HeadSheet, LeaveSheet } from "../family/access-sheets";
import { FamilySheet } from "../family/family-sheet";
import { InviteSheet } from "../family/invite-sheet";
import { PhotoViewer } from "../photo/photo-viewer";
import { LookSheet } from "../product/look-sheet";
import { NameSheet } from "../product/name-sheet";
import { ProductSheet } from "../product/product-sheet";
import { SyncSheet } from "../sync/sync-sheet";
import { SheetContext } from "./sheet";

/** All open sheets, one over another. The lower ones keep their state and their scroll. */
export function SheetStack() {
  const { sheets } = useScreensState(useScreens());
  useStatusBar(sheets);
  const top = sheets.findLast(({ closing }) => !closing);
  return sheets.map((sheet, index) => (
    <SheetContext
      key={sheet.id}
      value={{ ...sheet, isFirst: index === 0, isTop: sheet.id === top?.id }}
    >
      {content(sheet.view)}
    </SheetContext>
  ));
}

function content(view: View) {
  switch (view.type) {
    case "add":
      return <AddSheet {...view} />;
    case "product":
      return <ProductSheet {...view} />;
    case "name":
      return <NameSheet {...view} />;
    case "look":
      return <LookSheet {...view} />;
    case "photo":
      return <PhotoViewer {...view} />;
    case "department-of":
      return <DepartmentOfSheet {...view} />;
    case "departments":
      return <DepartmentsSheet />;
    case "department":
      return <DepartmentSheet {...view} />;
    case "family":
      return <FamilySheet />;
    case "invite":
      return <InviteSheet {...view} />;
    case "exclude":
      return <ExcludeSheet {...view} />;
    case "disconnect":
      return <DisconnectSheet {...view} />;
    case "head":
      return <HeadSheet />;
    case "leave":
      return <LeaveSheet />;
    case "sync":
      return <SyncSheet />;
  }
}
