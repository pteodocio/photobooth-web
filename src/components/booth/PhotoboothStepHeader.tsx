import React, { useState } from 'react'
import { X, Check, Volume2, VolumeX } from 'lucide-react'
import { sound } from '../../services/soundService'

export interface PhotoboothStepHeaderProps {
  currentStep: number // Mapped onto 5 honest stages: 1=Filter, 2=Frame, 3-4=Ready, 5=Shoot, 6-7=Save
  stepTitle: string
  stepSubtitle?: string
  legacyStepText?: string
  confirmExit?: boolean
  onExit: () => void
}

const STAGES = [
  { stage: 1, name: 'Filter' },
  { stage: 2, name: 'Frame' },
  { stage: 3, name: 'Ready' },
  { stage: 4, name: 'Shoot' },
  { stage: 5, name: 'Save' },
]

function mapToStage(step: number): number {
  if (step <= 1) return 1
  if (step === 2) return 2
  if (step <= 4) return 3
  if (step === 5) return 4
  return 5
}

export const PhotoboothStepHeader: React.FC<PhotoboothStepHeaderProps> = ({
  currentStep,
  stepTitle,
  stepSubtitle,
  confirmExit = false,
  onExit,
}) => {
  const [muted, setMuted] = useState(() => sound.isMuted())
  const [askExit, setAskExit] = useState(false)
  const activeStage = mapToStage(currentStep)

  const handleToggleMute = () => {
    const next = sound.toggleMute()
    setMuted(next)
    if (!next) sound.playClick()
  }

  const handleExitClick = () => {
    sound.playClick()
    if (confirmExit) {
      setAskExit(true)
    } else {
      onExit()
    }
  }

  return (
    <header className="w-full pb-3 mb-4 border-b border-black/[0.06] flex flex-col gap-3">
      {/* Top Bar: Brand, Unified 5-Stage Progress, Audio Mute, and Exit */}
      <div className="flex items-center justify-between gap-4">
        {/* Brand Studio Logo */}
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-xl bg-[#FFF0F3] text-[#FF4D6D] border border-[#FF4D6D]/20 flex items-center justify-center font-bold text-xs shadow-xs">
            4C
          </div>
          <div>
            <h2 className="text-xs sm:text-sm font-semibold text-[#1C1917] tracking-tight flex items-center gap-1.5 leading-none">
              <span>Korean 4-Cut</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/[0.04] text-[#78716C] font-normal">
                STUDIO
              </span>
            </h2>
            <p className="text-[10px] text-[#A8A29E] mt-0.5 leading-none">
              Minimalist Photo Studio
            </p>
          </div>
        </div>

        {/* Desktop 5-Stage Stepper Breadcrumbs */}
        <nav
          aria-label="Photobooth Progress"
          className="hidden md:flex items-center gap-1 p-1 rounded-2xl bg-black/[0.02] border border-black/[0.05]"
        >
          {STAGES.map((s, idx) => {
            const isCompleted = activeStage > s.stage
            const isCurrent = activeStage === s.stage
            return (
              <React.Fragment key={s.stage}>
                <div
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-medium transition-[background-color,color] duration-150 ${
                    isCurrent
                      ? 'bg-white text-[#FF4D6D] shadow-xs font-semibold'
                      : isCompleted
                      ? 'text-[#1C1917] opacity-80'
                      : 'text-[#A8A29E]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-mono font-bold ${
                      isCurrent
                        ? 'bg-[#FF4D6D] text-white'
                        : isCompleted
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-black/[0.04] text-[#A8A29E]'
                    }`}
                  >
                    {isCompleted ? <Check size={9} strokeWidth={3} /> : s.stage}
                  </span>
                  <span>{s.name}</span>
                </div>
                {idx < STAGES.length - 1 && (
                  <span className="text-black/15 text-[10px]">·</span>
                )}
              </React.Fragment>
            )
          })}
        </nav>

        {/* Audio Mute & Exit Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleMute}
            className="p-1.5 rounded-xl bg-black/[0.03] hover:bg-black/[0.06] text-[#78716C] hover:text-[#1C1917] border border-black/[0.04] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D]"
            title={muted ? 'Unmute Sound' : 'Mute Sound'}
            aria-label={muted ? 'Unmute Sound' : 'Mute Sound'}
          >
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>

          <button
            type="button"
            onClick={handleExitClick}
            className="p-1.5 rounded-xl bg-black/[0.03] hover:bg-black/[0.06] text-[#78716C] hover:text-[#1C1917] border border-black/[0.04] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D]"
            title="Exit Session"
            aria-label="Exit Session"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Inline Exit Confirmation */}
      {askExit && (
        <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#FFF0F3] border border-[#FF4D6D]/20 text-xs text-[#1C1917]">
          <span>Leave this session and clear your current strip?</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAskExit(false)}
              className="px-2.5 py-1 rounded-lg bg-white text-[#78716C] hover:text-[#1C1917] border border-black/[0.06] font-medium cursor-pointer"
            >
              Stay
            </button>
            <button
              type="button"
              onClick={() => {
                setAskExit(false)
                onExit()
              }}
              className="px-2.5 py-1 rounded-lg bg-[#FF4D6D] hover:bg-[#E11D48] text-white font-semibold cursor-pointer"
            >
              Exit
            </button>
          </div>
        </div>
      )}

      {/* Screen Title & Unified Progress Indicator */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="md:hidden text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-[#FFF0F3] text-[#FF4D6D] border border-[#FF4D6D]/20">
              {activeStage}/5
            </span>
            <h1 className="text-base sm:text-lg font-semibold text-[#1C1917] tracking-tight">
              {stepTitle}
            </h1>
          </div>
          {stepSubtitle && (
            <p className="text-xs text-[#78716C] mt-0.5">{stepSubtitle}</p>
          )}
        </div>

        <div className="hidden sm:block text-[11px] text-[#A8A29E] font-medium">
          Step {activeStage} of 5
        </div>
      </div>
    </header>
  )
}
