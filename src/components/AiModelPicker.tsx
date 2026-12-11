import { useMutation, useQuery } from "convex/react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api.js";
import { errorMessage } from "@/lib/errorMessage.ts";

// Which AI writes the user's pages and stores on the Launch site: Claude or Kimi (convex/aiModel.ts). The user's choice, saved on the account.

export default function AiModelPicker() {
  const mine = useQuery(api.aiModel.mine, {});
  const set = useMutation(api.aiModel.set);
  if (!mine) return null;
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title="The AI that writes your pages and stores. Claude is the default; Kimi is another model.">
      <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span className="hidden md:inline">AI</span>
      <select
        aria-label="AI model"
        value={mine.model}
        onChange={(e) => {
          set({ model: e.target.value }).catch((err) => toast.error(errorMessage(err, "Couldn't change the AI model")));
        }}
        className="h-9 rounded-lg border border-input bg-background px-2 text-sm text-foreground"
      >
        <option value="claude">Claude</option>
        <option value="kimi" disabled={!mine.kimiAvailable}>
          {mine.kimiAvailable ? "Kimi" : "Kimi (not set up)"}
        </option>
      </select>
    </label>
  );
}
