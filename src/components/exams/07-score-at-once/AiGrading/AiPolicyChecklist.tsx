"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { useId, useState } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  aiGradingPoliciesQuery,
  createAiGradingPolicyMutation,
  deleteAiGradingPolicyMutation,
  updateAiGradingPolicyMutation,
} from "@/queries/aiGrading"

interface AiPolicyChecklistProps {
  /** 今回使う方針の id */
  selectedPolicyIds: ReadonlySet<string>
  onSelectedPolicyIdsChange: (policyIds: Set<string>) => void
}

/**
 * メモリ（先生ごと）。今回の AI採点で使うものにチェックを入れる。
 * ここで足す・直す・消すこともできる（AI が勝手に足すことはない）
 */
export function AiPolicyChecklist({
  selectedPolicyIds,
  onSelectedPolicyIdsChange,
}: AiPolicyChecklistProps) {
  const { data: policies = [] } = useQuery(aiGradingPoliciesQuery())
  const createPolicy = useMutation(createAiGradingPolicyMutation())
  const updatePolicy = useMutation(updateAiGradingPolicyMutation())
  const deletePolicy = useMutation(deleteAiGradingPolicyMutation())
  const [newText, setNewText] = useState("")
  const policyLabelIdPrefix = useId()
  const [editing, setEditing] = useState<{
    policyId: string
    text: string
  } | null>(null)

  const toggle = (policyId: string, checked: boolean) => {
    const next = new Set(selectedPolicyIds)
    if (checked) next.add(policyId)
    else next.delete(policyId)
    onSelectedPolicyIdsChange(next)
  }

  const addPolicy = () => {
    const text = newText.trim()
    if (text === "") return
    createPolicy.mutate(text, {
      onSuccess: (policy) => {
        setNewText("")
        onSelectedPolicyIdsChange(new Set([...selectedPolicyIds, policy.id]))
      },
    })
  }

  return (
    <div className="space-y-2">
      <Label>メモリ</Label>
      <p className="text-xs text-muted-foreground">
        先生が決めた採点の決まりです。今回使うものにチェックを入れてください。次の
        AI採点でも使えます。
      </p>
      {policies.length === 0 ? (
        <p className="text-sm text-muted-foreground">まだありません。</p>
      ) : (
        <ul className="space-y-1" aria-label="メモリ">
          {policies.map((policy) =>
            editing?.policyId === policy.id ? (
              <li key={policy.id} className="flex items-center gap-2">
                <Input
                  autoFocus
                  value={editing.text}
                  aria-label="メモリの文"
                  onChange={(event) =>
                    setEditing({
                      policyId: policy.id,
                      text: event.target.value,
                    })
                  }
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.nativeEvent.isComposing
                    ) {
                      updatePolicy.mutate(editing, {
                        onSuccess: () => setEditing(null),
                      })
                    }
                    if (event.key === "Escape") {
                      event.stopPropagation()
                      setEditing(null)
                    }
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  onPress={() =>
                    updatePolicy.mutate(editing, {
                      onSuccess: () => setEditing(null),
                    })
                  }
                >
                  保存
                </Button>
              </li>
            ) : (
              <li key={policy.id} className="flex items-center gap-2">
                <Checkbox
                  id={`ai-policy-${policy.id}`}
                  aria-labelledby={`${policyLabelIdPrefix}-${policy.id}`}
                  isSelected={selectedPolicyIds.has(policy.id)}
                  onChange={(isSelected) => toggle(policy.id, isSelected)}
                />
                <label
                  id={`${policyLabelIdPrefix}-${policy.id}`}
                  htmlFor={`ai-policy-${policy.id}`}
                  className="min-w-0 flex-1 text-sm"
                >
                  {policy.text}
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`「${policy.text}」を編集`}
                  onPress={() =>
                    setEditing({ policyId: policy.id, text: policy.text })
                  }
                >
                  <Pencil className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`「${policy.text}」を削除`}
                  onPress={() => {
                    deletePolicy.mutate(policy.id)
                    toggle(policy.id, false)
                  }}
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            )
          )}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <Input
          value={newText}
          placeholder="例：何か書き込みがあれば誤答にする"
          aria-label="新しいメモリ"
          onChange={(event) => setNewText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault()
              addPolicy()
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onPress={addPolicy}
          isDisabled={newText.trim() === "" || createPolicy.isPending}
        >
          <Plus className="size-4" />
          追加
        </Button>
      </div>
    </div>
  )
}
