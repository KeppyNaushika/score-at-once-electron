"use client"

import { useId } from "react"

import {
  ALPHANUMERIC_PASSCODE_MAX_LENGTH,
  ALPHANUMERIC_PASSCODE_MIN_LENGTH,
  type PasscodeType,
  toPasscodeType,
} from "@/components/auth/hooks/usePasscodeSettings"
import { MaskedInputOTPSlot } from "@/components/common/MaskedInputOTPSlot"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { InputOTP, InputOTPGroup } from "@/components/ui/input-otp"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface PasscodeSettingsCardProps {
  passcodeType: PasscodeType
  passcode: string
  onPasscodeTypeChange: (passcodeType: PasscodeType) => void
  onPasscodeChange: (passcode: string) => void
}

interface PasscodeInputProps {
  passcodeType: PasscodeType
  passcode: string
  onPasscodeChange: (passcode: string) => void
}

function PasscodeInput({
  passcodeType,
  passcode,
  onPasscodeChange,
}: PasscodeInputProps) {
  const passcodeInputId = useId()

  if (passcodeType === "4digit") {
    return (
      <div className="space-y-2">
        <Label htmlFor={passcodeInputId}>4桁パスコード</Label>
        <InputOTP
          id={passcodeInputId}
          maxLength={4}
          value={passcode}
          onChange={onPasscodeChange}
          pattern="[0-9]*"
        >
          <InputOTPGroup>
            <MaskedInputOTPSlot index={0} />
            <MaskedInputOTPSlot index={1} />
            <MaskedInputOTPSlot index={2} />
            <MaskedInputOTPSlot index={3} />
          </InputOTPGroup>
        </InputOTP>
      </div>
    )
  }

  if (passcodeType === "6digit") {
    return (
      <div className="space-y-2">
        <Label htmlFor={passcodeInputId}>6桁パスコード</Label>
        <InputOTP
          id={passcodeInputId}
          maxLength={6}
          value={passcode}
          onChange={onPasscodeChange}
          pattern="[0-9]*"
        >
          <InputOTPGroup>
            <MaskedInputOTPSlot index={0} />
            <MaskedInputOTPSlot index={1} />
            <MaskedInputOTPSlot index={2} />
            <MaskedInputOTPSlot index={3} />
            <MaskedInputOTPSlot index={4} />
            <MaskedInputOTPSlot index={5} />
          </InputOTPGroup>
        </InputOTP>
      </div>
    )
  }

  if (passcodeType === "alphanumeric") {
    return (
      <div className="space-y-2">
        <Label htmlFor={passcodeInputId}>英数字パスコード</Label>
        <Input
          id={passcodeInputId}
          type="password"
          value={passcode}
          onChange={(e) => onPasscodeChange(e.target.value)}
          placeholder="半角の英字と数字で入力"
          minLength={ALPHANUMERIC_PASSCODE_MIN_LENGTH}
          maxLength={ALPHANUMERIC_PASSCODE_MAX_LENGTH}
        />
      </div>
    )
  }

  return null
}

/** パスコードの種類の選択と、種類に応じた入力欄 */
export function PasscodeSettingsCard({
  passcodeType,
  passcode,
  onPasscodeTypeChange,
  onPasscodeChange,
}: PasscodeSettingsCardProps) {
  const passcodeTypeSelectId = useId()

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">パスコード設定</CardTitle>
        <CardDescription className="text-xs">
          間違って他のユーザーを選択しないための簡単なパスコードです
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label id={`${passcodeTypeSelectId}-label`}>パスコードタイプ</Label>
          <Select
            aria-labelledby={`${passcodeTypeSelectId}-label`}
            value={passcodeType}
            placeholder="パスコードタイプを選択"
            onChange={(key) => {
              if (key !== null)
                onPasscodeTypeChange(toPasscodeType(String(key)))
            }}
          >
            <SelectTrigger id={passcodeTypeSelectId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem id="none">パスコードなし</SelectItem>
              <SelectItem id="4digit">4桁数字</SelectItem>
              <SelectItem id="6digit">6桁数字</SelectItem>
              <SelectItem id="alphanumeric">英数字</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <PasscodeInput
          passcodeType={passcodeType}
          passcode={passcode}
          onPasscodeChange={onPasscodeChange}
        />
      </CardContent>
    </Card>
  )
}
