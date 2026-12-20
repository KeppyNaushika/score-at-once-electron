"use client"

import { Button } from "@/components/ui/button"

export default function GlobalError({
  error: _error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html>
      <body>
        <div className="flex min-h-screen flex-col items-center justify-center">
          <div className="text-center">
            <h2 className="mb-4 text-2xl font-bold text-gray-900">
              問題が発生しました
            </h2>
            <p className="mb-6 text-gray-600">
              画面の表示中にエラーが発生しました。
            </p>
            <Button onPress={reset} variant="default">
              再読み込み
            </Button>
          </div>
        </div>
      </body>
    </html>
  )
}
