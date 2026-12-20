"use client"

import { useMutation } from "@tanstack/react-query"
import { ArrowUp } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import {
  type AiPolicyRevisionProposal,
  applyAiPolicyRevisionMutation,
  requestAiPolicyRevisionMutation,
} from "@/queries/aiGrading"

import { policyRevisionChanges } from "../utils/policyRevisionDiff"
import { AiPolicyChangeCard } from "./AiPolicyChangeCard"

/** この画面でのやり取り1往復（画面を離れたら消える。保存するのは方針だけ） */
interface PolicyChatTurn {
  id: string
  request: string
  /** 依頼したときの方針の id（適用の前に、一覧が変わっていないか確かめる） */
  basePolicyIds: string[]
  proposal: AiPolicyRevisionProposal | null
  errorMessage: string
  cardState: "open" | "applied" | "dismissed"
}

interface AiPolicyChatProps {
  policies: readonly { id: string; text: string }[]
}

const sameIds = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length &&
  left.every((policyId) => right.includes(policyId))

/**
 * メモリの変更を AI に依頼する（チャットのように）。AI の案は変更の札で見せ、
 * 先生が「適用する」まで方針は変わらない。送るのはメモリの文面と依頼内容だけ
 */
export function AiPolicyChat({ policies }: AiPolicyChatProps) {
  const requestRevision = useMutation(requestAiPolicyRevisionMutation())
  const applyRevision = useMutation(applyAiPolicyRevisionMutation())
  const [turns, setTurns] = useState<PolicyChatTurn[]>([])
  const [draft, setDraft] = useState("")
  const currentIds = policies.map((policy) => policy.id)

  const updateTurn = (turnId: string, change: Partial<PolicyChatTurn>) =>
    setTurns((prev) =>
      prev.map((turn) => (turn.id === turnId ? { ...turn, ...change } : turn))
    )

  const send = () => {
    const request = draft.trim()
    if (request === "" || requestRevision.isPending) return
    const turn: PolicyChatTurn = {
      id: crypto.randomUUID(),
      request,
      basePolicyIds: currentIds,
      proposal: null,
      errorMessage: "",
      cardState: "open",
    }
    const history = turns.flatMap((previous) =>
      previous.proposal
        ? [{ request: previous.request, reply: previous.proposal.reply }]
        : []
    )
    setTurns((prev) => [...prev, turn])
    setDraft("")
    requestRevision.mutate(
      { request, history },
      {
        onSuccess: (proposal) => updateTurn(turn.id, { proposal }),
        onError: (error) =>
          updateTurn(turn.id, { errorMessage: error.message }),
      }
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {turns.length > 0 && (
        <ol className="space-y-3" aria-label="AI とのやり取り">
          {turns.map((turn) => {
            const changes = turn.proposal
              ? policyRevisionChanges(policies, turn.proposal.policies)
              : []
            const isStale = !sameIds(turn.basePolicyIds, currentIds)
            return (
              <li key={turn.id} className="space-y-2">
                <p className="ml-auto w-fit max-w-[80%] rounded-2xl bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
                  {turn.request}
                </p>
                <div className="w-fit max-w-[80%] rounded-2xl bg-muted px-3 py-2 text-sm">
                  {turn.proposal ? (
                    <>
                      <p className="whitespace-pre-wrap">
                        {turn.proposal.reply}
                      </p>
                      {changes.length > 0 && (
                        <AiPolicyChangeCard
                          changes={changes}
                          state={
                            turn.cardState === "open" && isStale
                              ? "stale"
                              : turn.cardState
                          }
                          isApplying={applyRevision.isPending}
                          onDismiss={() =>
                            updateTurn(turn.id, { cardState: "dismissed" })
                          }
                          onApply={() =>
                            applyRevision.mutate(
                              {
                                basePolicyIds: turn.basePolicyIds,
                                policies: turn.proposal?.policies ?? [],
                              },
                              {
                                onSuccess: () =>
                                  updateTurn(turn.id, { cardState: "applied" }),
                              }
                            )
                          }
                        />
                      )}
                    </>
                  ) : turn.errorMessage ? (
                    <p className="text-destructive">{turn.errorMessage}</p>
                  ) : (
                    <Spinner
                      className="size-4 text-muted-foreground"
                      aria-label="AI が考えています"
                    />
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}
      <div className="relative">
        <Textarea
          value={draft}
          rows={2}
          placeholder="AI に変更を依頼（例：似た決まりをまとめて）"
          aria-label="AI への変更依頼"
          className="resize-none pr-12"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault()
              send()
            }
          }}
        />
        <Button
          size="icon"
          className="absolute right-2 bottom-2 size-8 rounded-full"
          aria-label="依頼を送信"
          isDisabled={draft.trim() === "" || requestRevision.isPending}
          onPress={send}
        >
          <ArrowUp className="size-4" />
        </Button>
      </div>
    </div>
  )
}
