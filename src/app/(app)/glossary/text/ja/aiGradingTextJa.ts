import type { AiGradingTermId } from "../../categories/aiGradingCategory"
import type { GlossaryTermText } from "../../types"

export const AI_GRADING_TEXT_JA: Record<AiGradingTermId, GlossaryTermText> = {
  aiGrading: {
    label: "AI採点",
    summary:
      "設問1問分の答案を画像のまま AI に一度に送り、全員分を同じ基準で判定させる、実験的な機能。AI の判定は、教員が採点に反映するまで点にならない。",
    variants: [],
    avoidedAliases: ["AI 採点", "VLM 採点"],
    distinctions: {},
  },
  aiGradingSession: {
    label: "AI採点の回",
    summary:
      "教員がモーダルで設問を選んで始めた1回。添付した資料・メモリ・気をつけてほしいこと・事業者と送り方を持つ。「AI採点」のタブに、自分の回の設問と状態を並べる。",
    variants: ["回"],
    avoidedAliases: [],
    distinctions: {},
  },
  aiGradingPolicy: {
    label: "メモリ",
    summary:
      "教員が決めた採点の決まり（「何か書き込みがあれば誤答にする」など）の一覧。教員ごとに持ち、AI採点を始めるときに使うものを選ぶ。AI採点の会話で出てきた決まりを AI が見つけて、設定に従って追加する（自動で追加して知らせる／追加するか聞く／提案しない）。チャットの発言を右クリックするか、発言の横の「…」を押して、教員が自分で追加することもできる。",
    variants: [],
    avoidedAliases: [],
    distinctions: {
      rubricItem:
        "採点項目は答案にチェックを入れて点を出す基準。メモリは AI に伝える採点の決まり。",
    },
  },
  aiGradingJudgment: {
    label: "判定（AI）",
    summary:
      "答案1件に対する AI の判定。読み取りと配点理由を持つ。確認で選んだ扱いがあればそれが優先し、教員が採点に反映したときだけ、その教員の採点へ写す。",
    variants: ["AI提案"],
    avoidedAliases: ["試行"],
    distinctions: {
      questionScore:
        "採点は教員自身の結果。AI の判定は別に持ち、反映するまで出力にも成績算出にも入らない。",
    },
  },
  aiGradingConfirmation: {
    label: "確認（AI）",
    summary:
      "AI がメモリや資料から決めきれなかった答案について、教員に扱いを尋ねるもの。選択肢（おすすめは先頭）か「その他」で答え、「その他」なら AI がその答案を判断し直す。",
    variants: ["確認"],
    avoidedAliases: ["問いかけ"],
    distinctions: {
      scoreDecision:
        "採点確定は採点者どうしの採点の不一致を決める。確認は AI に扱いを伝える。",
    },
  },
}
