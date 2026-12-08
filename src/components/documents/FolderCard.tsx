import { Check, Edit, FolderInput, Menu, Palette, Star, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { FOLDER_COLORS, type FolderColor } from "@/lib/documents";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { folderColors, type FolderTile } from "./folder-meta";

export interface FolderActions {
  onOpen: (tile: FolderTile) => void;
  onRename?: (id: string) => void;
  onChangeColor?: (id: string, color: FolderColor) => void;
  onToggleFavorite?: (id: string) => void;
  onMove?: (id: string) => void;
  onDelete?: (id: string) => void;
}

export function FolderCard({ folder, actions }: { folder: FolderTile; actions: FolderActions }) {
  const colors = folderColors[folder.color];
  const Icon = folder.icon;
  const editable = !folder.virtual;
  return (
    <div className="relative group" data-testid="folder-tile">
      <div className={cn("absolute -top-2 left-4 w-20 h-4 rounded-t-lg", colors.tab)} />
      <div
        role="button"
        tabIndex={0}
        aria-label={`Open ${folder.name}`}
        onClick={() => actions.onOpen(folder)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), actions.onOpen(folder))}
        className={cn("relative rounded-xl p-4 min-h-[140px] transition-all duration-200 hover:shadow-lg cursor-pointer shadow-sm border border-border/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", colors.card)}
      >
        <div className={cn("absolute top-0 left-0 right-0 h-2 rounded-t-xl", colors.tab)} />
        <div className="flex items-start justify-between mt-2 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Icon className={cn("h-5 w-5 flex-shrink-0", colors.text)} />
            <h3 className="font-semibold text-foreground text-sm leading-tight truncate">{folder.name}</h3>
            {folder.isFavorite && <Star className="h-4 w-4 text-warning fill-warning flex-shrink-0" />}
          </div>
          {editable && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                <button aria-label={`Folder Actions For ${folder.name}`} className="p-1.5 rounded-lg bg-background/50 hover:bg-background text-muted-foreground transition-colors">
                  <Menu className="h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48 bg-background border border-border shadow-lg z-50" onClick={(e) => e.stopPropagation()}>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger className="gap-2"><Palette className="h-4 w-4" />Change Color</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="bg-background border border-border shadow-lg">
                    {FOLDER_COLORS.map((color) => (
                      <DropdownMenuItem key={color} className="gap-2" onClick={() => actions.onChangeColor?.(folder.id, color)}>
                        <div className={cn("h-4 w-4 rounded-full", folderColors[color].dot)} />
                        {folderColors[color].name}
                        {folder.color === color && <Check className="h-4 w-4 ml-auto" />}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuItem className="gap-2" onClick={() => actions.onRename?.(folder.id)}><Edit className="h-4 w-4" />Rename</DropdownMenuItem>
                <DropdownMenuItem className="gap-2" onClick={() => actions.onMove?.(folder.id)}><FolderInput className="h-4 w-4" />Move To</DropdownMenuItem>
                <DropdownMenuItem className="gap-2" onClick={() => actions.onToggleFavorite?.(folder.id)}>
                  <Star className={cn("h-4 w-4", folder.isFavorite && "fill-current")} />
                  {folder.isFavorite ? "Remove From Favorites" : "Add To Favorites"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="gap-2 text-destructive focus:text-destructive" onClick={() => actions.onDelete?.(folder.id)}><Trash2 className="h-4 w-4" />Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        <p className="text-sm mt-1 text-muted-foreground tabular-nums">
          {folder.fileCount === null ? folder.subtitle ?? "" : `${folder.fileCount} ${folder.fileCount === 1 ? "File" : "Files"}`}
          {folder.hasChildren && <span className="ml-2 text-xs">• Has Sub-Folders</span>}
        </p>
        <div className={cn("absolute bottom-3 left-4 right-4 px-3 py-1.5 rounded-lg text-xs", colors.accent)}>
          <span className="text-muted-foreground">Last Modified: </span>
          <span className="font-medium text-foreground tabular-nums">{folder.lastModified ? format(new Date(folder.lastModified), "MMM dd") : "—"}</span>
        </div>
      </div>
    </div>
  );
}
