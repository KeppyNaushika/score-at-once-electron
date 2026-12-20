import { ConfirmationTitleRow } from "@/components/common/ConfirmationTitleRow"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"

interface FullWidthPasteDialogProps {
  open: boolean
  /** 半角へ寄せるか（閉じただけのときは false＝そのまま） */
  onAnswer: (toHalfWidthChars: boolean) => void
}

/**
 * 貼り付けに全角文字が含まれるとき、半角へ寄せてよいかを尋ねる。
 *
 * 全角を黙って半角へ変えない。`Ａ` と `A` が別の評語でありうるので、寄せてよいかを
 * 貼り付けのたびに（1回だけ）尋ねる。閉じただけのときは「そのまま」と同じ扱いにする
 * （黙って変換する方には倒さない）。
 */
export function FullWidthPasteDialog({
  open,
  onAnswer,
}: FullWidthPasteDialogProps) {
  return (
    <AlertDialog
      isOpen={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onAnswer(false)
      }}
    >
      <AlertDialogHeader>
        <ConfirmationTitleRow variant="default" icon="help">
          <AlertDialogTitle>全角文字が検知されました</AlertDialogTitle>
        </ConfirmationTitleRow>
        <AlertDialogDescription>
          半角文字でよろしいですか？「そのまま貼り付ける」を選ぶと、貼り付けた文字のまま入力します。
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        {/* 閉じる口（slot="close"）。閉じると onOpenChange から onAnswer(false) が呼ばれる */}
        <AlertDialogCancel>そのまま貼り付ける</AlertDialogCancel>
        {/* AlertDialogAction（slot="close"）は自分の onPress より先に閉じる処理が走り、
              onAnswer(false) が先に届いてしまう。閉じる口でない Button で答え、閉じるのは
              呼び出し側（答えると open が false になる）に任せる */}
        <Button onPress={() => onAnswer(true)}>半角にする</Button>
      </AlertDialogFooter>
    </AlertDialog>
  )
}
