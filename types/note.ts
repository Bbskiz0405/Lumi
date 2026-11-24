/** A user tag name (see note_tags in settings), or the anniversary marker used by the calendar. */
export type NoteCategory = string;

export interface Note {
  id: string;
  entry_id: string | null;
  content: string;
  category: NoteCategory | null;
  tag: string | null;
  /** 1 = pinned to the top of the notes list. */
  pinned: number;
  created_at: string;
}
