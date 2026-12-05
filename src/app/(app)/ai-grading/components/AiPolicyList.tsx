"use client"

import { useMutation } from "@tanstack/react-query"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  createAiGradingPolicyMutation,
  deleteAiGradingPolicyMutation,
  updateAiGradingPolicyMutation,
} from "@/queries/aiGrading"

interface AiPolicyListProps {
  policies: readonly { id: string; text: string }[]
}

/** 採点の方針の一覧。先生がその場で追加・編集・削除する */
export function AiPolicyList({ policies }: AiPolicyListProps) {
  const createPolicy = useMutation(createAiGradingPolicyMutation())
  const updatePolicy = useMutation(updateAiGradingPolicyMutation())
  const deletePolicy = useMutation(deleteAiGradingPolicyMutation())
  const [newText, setNewText] = useState("")
  const [editing, setEditing] = useState<{
    policyId: string
    text: string
  } | null>(null)

  const saveEditing = () => {
    if (!editing) return
    updatePolicy.mutate(editing, { onSuccess: () => setEditing(null) })
  }
  const addPolicy = () => {
    if (newText.trim() === "") return
    createPolicy.mutate(newText, { onSuccess: () => setNewText("") })
  }

  return (
    <div className="space-y-2">
      <ol className="divide-y rounded-lg border" aria-label="採点の方針">
        {policies.map((policy) => (
          <li
            key={policy.id}
            className="group flex min-h-11 items-center gap-2 px-3 py-1.5"
          >
            {editing?.policyId === policy.id ? (
              <Input
                autoFocus
                value={editing.text}
                aria-label="方針の文"
                onChange={(event) =>
                  setEditing({ policyId: policy.id, text: event.target.value })
                }
                onBlur={saveEditing}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    saveEditing()
                  }
                  if (event.key === "Escape") setEditing(null)
                }}
              />
            ) : (
              <>
                <span className="min-w-0 flex-1 text-sm">{policy.text}</span>
                <span className="flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`「${policy.text}」を編集`}
                    onClick={() =>
                      setEditing({ policyId: policy.id, text: policy.text })
                    }
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`「${policy.text}」を削除`}
                    onClick={() => deletePolicy.mutate(policy.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </span>
              </>
            )}
          </li>
        ))}
        <li className="flex items-center gap-2 px-3 py-1.5">
          <Plus className="size-4 shrink-0 text-muted-foreground" />
          <Input
            value={newText}
            placeholder="方針を追加"
            aria-label="新しい方針"
            className="border-0 shadow-none focus-visible:ring-0"
            onChange={(event) => setNewText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault()
                addPolicy()
              }
            }}
          />
        </li>
      </ol>
    </div>
  )
}
