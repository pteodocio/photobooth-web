import type { CameraFacingMode } from '../core/types'

export interface CameraZoomCapabilities {
  min: number
  max: number
  step: number
  current: number
}

type ZoomTrackCapabilities = MediaTrackCapabilities & {
  zoom?: { min: number; max: number; step?: number }
}

type ZoomTrackSettings = MediaTrackSettings & {
  zoom?: number
}

export class CameraService {
  private static currentStream: MediaStream | null = null
  private static currentVideoElement: HTMLVideoElement | null = null
  private static currentFacingMode: CameraFacingMode = 'user'
  private static currentMirrored = true
  private static lastDeviceId: string | null = null
  private static startRequestId = 0

  static isMirrored(): boolean {
    return this.currentMirrored
  }

  static getFacingMode(): CameraFacingMode {
    return this.currentFacingMode
  }

  /**
   * Returns hardware zoom capabilities for the active video track, or null if unsupported.
   */
  static getZoomCapabilities(): CameraZoomCapabilities | null {
    const track = this.currentStream ? this.getPrimaryVideoTrack(this.currentStream) : undefined
    if (!track || typeof track.getCapabilities !== 'function') return null

    const caps = track.getCapabilities() as ZoomTrackCapabilities
    if (!caps?.zoom || typeof caps.zoom.min !== 'number' || typeof caps.zoom.max !== 'number') {
      return null
    }
    if (caps.zoom.max <= caps.zoom.min) return null

    const settings = (typeof track.getSettings === 'function' ? track.getSettings() : {}) as ZoomTrackSettings
    const current = typeof settings.zoom === 'number' ? settings.zoom : Math.min(Math.max(1, caps.zoom.min), caps.zoom.max)

    return {
      min: caps.zoom.min,
      max: caps.zoom.max,
      step: typeof caps.zoom.step === 'number' && caps.zoom.step > 0 ? caps.zoom.step : 0.1,
      current,
    }
  }

  /**
   * Applies hardware zoom clamped to the device's real supported range (never CSS fake zoom).
   */
  static async setZoom(level: number): Promise<number | null> {
    const track = this.currentStream ? this.getPrimaryVideoTrack(this.currentStream) : undefined
    const caps = this.getZoomCapabilities()
    if (!track || !caps || typeof track.applyConstraints !== 'function') return null

    const clamped = Math.min(Math.max(level, caps.min), caps.max)
    try {
      await track.applyConstraints({
        advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
      })
      return clamped
    } catch {
      return null
    }
  }

  /**
   * Resets rear camera zoom to its natural 1x default when hardware zoom is controllable.
   */
  private static async normalizeRearZoom(stream: MediaStream): Promise<void> {
    const track = this.getPrimaryVideoTrack(stream)
    if (!track || typeof track.getCapabilities !== 'function' || typeof track.applyConstraints !== 'function') {
      return
    }
    const caps = track.getCapabilities() as ZoomTrackCapabilities
    if (!caps?.zoom || typeof caps.zoom.min !== 'number' || typeof caps.zoom.max !== 'number') {
      return
    }
    // Prefer native 1x if supported within the device's hardware range; otherwise its minimum un-zoomed FOV
    const naturalZoom = caps.zoom.min <= 1 && caps.zoom.max >= 1 ? 1 : caps.zoom.min
    const settings = (typeof track.getSettings === 'function' ? track.getSettings() : {}) as ZoomTrackSettings
    if (typeof settings.zoom === 'number' && Math.abs(settings.zoom - naturalZoom) < 0.01) {
      return
    }
    try {
      await track.applyConstraints({
        advanced: [{ zoom: naturalZoom } as MediaTrackConstraintSet],
      })
    } catch {
      // Ignore if device refuses programmatic zoom reset
    }
  }

  /**
   * Selects the primary 1x rear camera device, avoiding ultra-wide (0.5x), telephoto, macro, or depth lenses.
   */
  static pickPreferredRearDevice(devices: MediaDeviceInfo[], excludeDeviceId?: string | null): MediaDeviceInfo | null {
    const videoInputs = devices.filter(d => d.kind === 'videoinput' && d.deviceId)
    if (videoInputs.length === 0) return null

    const candidates = videoInputs.filter(d => d.deviceId !== excludeDeviceId)
    const pool = candidates.length > 0 ? candidates : videoInputs

    const isRear = (d: MediaDeviceInfo) => /\b(back|rear|environment|world)\b/i.test(d.label || '')
    const isSecondaryLens = (d: MediaDeviceInfo) =>
      /\b(ultra[\s-]?wide|0\.5x|0\.6x|tele(photo)?|macro|depth|mono(chrome)?|tof|ir|infrared|dual|triple)\b/i.test(
        d.label || ''
      )
    const isMainRear = (d: MediaDeviceInfo) =>
      /\b(main|primary|camera2\s*0|wide\b(?!\s*angle))/i.test(d.label || '') && !isSecondaryLens(d)

    const rearPool = pool.filter(isRear)
    if (rearPool.length > 0) {
      const mainRear = rearPool.find(isMainRear)
      if (mainRear) return mainRear
      const standardRear = rearPool.find(d => !isSecondaryLens(d))
      if (standardRear) return standardRear
      return rearPool[0]
    }

    // Fallback when labels are hidden before permission: skip front-labeled cameras
    const nonFront = pool.filter(d => !/\b(front|user|selfie|facetime)\b/i.test(d.label || ''))
    return nonFront.find(d => !isSecondaryLens(d)) || nonFront[0] || pool[0]
  }

  private static getPrimaryVideoTrack(stream: MediaStream): MediaStreamTrack | undefined {
    if (typeof stream.getVideoTracks === 'function') {
      return stream.getVideoTracks()[0]
    }
    if (typeof stream.getTracks === 'function') {
      return stream.getTracks()[0]
    }
    return undefined
  }

  static detectShouldMirror(stream: MediaStream, requestedFacingMode: CameraFacingMode): boolean {
    const track = this.getPrimaryVideoTrack(stream)
    const settings = typeof track?.getSettings === 'function' ? track.getSettings() : undefined

    if (
      settings?.facingMode === 'environment' ||
      settings?.facingMode === 'left' ||
      settings?.facingMode === 'right'
    ) {
      return false
    }
    if (settings?.facingMode === 'user') {
      return true
    }

    const label = track?.label || ''
    if (/\b(back|rear|environment|world)\b/i.test(label)) {
      return false
    }
    if (/\b(front|user|selfie|facetime)\b/i.test(label)) {
      return true
    }

    return requestedFacingMode === 'user'
  }

  private static stopStreamTracks(stream: MediaStream | null): void {
    if (!stream || typeof stream.getTracks !== 'function') return
    stream.getTracks().forEach(track => {
      try {
        track.stop()
      } catch {}
    })
  }

  private static async acquireStream(facingMode: CameraFacingMode): Promise<MediaStream> {
    // For rear camera: prefer the primary 1x lens with its native default resolution/FOV (avoids HAL sensor cropping & ultra-wide/telephoto traps).
    // For front camera: keep existing 1280x960 ideal resolution behavior unchanged.
    const frontResolution = { width: { ideal: 1280 }, height: { ideal: 960 } }

    if (facingMode === 'environment' && typeof navigator.mediaDevices.enumerateDevices === 'function') {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices()
        const labeledRear = devices.filter(
          d => d.kind === 'videoinput' && d.deviceId && /\b(back|rear|environment|world)\b/i.test(d.label || '')
        )
        if (labeledRear.length > 1) {
          const preferred = this.pickPreferredRearDevice(devices, this.lastDeviceId)
          if (preferred?.deviceId) {
            return await navigator.mediaDevices.getUserMedia({
              video: { deviceId: { exact: preferred.deviceId } },
              audio: false,
            })
          }
        }
      } catch {
        // Fall through to standard facingMode constraint
      }
    }

    try {
      const videoConstraints: MediaTrackConstraints =
        facingMode === 'environment'
          ? { facingMode: { exact: facingMode } }
          : { facingMode: { exact: facingMode }, ...frontResolution }
      return await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      })
    } catch {
      // Fallback for desktop webcams or devices without exact facingMode metadata
    }

    if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
      try {
        const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
          d => d.kind === 'videoinput' && d.deviceId
        )
        if (devices.length >= 2) {
          const alternate =
            facingMode === 'environment'
              ? this.pickPreferredRearDevice(devices, this.lastDeviceId)
              : (this.lastDeviceId && devices.find(d => d.deviceId !== this.lastDeviceId)) || devices[0]
          if (alternate?.deviceId) {
            const videoConstraints: MediaTrackConstraints =
              facingMode === 'environment'
                ? { deviceId: { exact: alternate.deviceId } }
                : { deviceId: { exact: alternate.deviceId }, ...frontResolution }
            return await navigator.mediaDevices.getUserMedia({
              video: videoConstraints,
              audio: false,
            })
          }
        }
      } catch {
        // Continue to ideal facingMode fallback
      }
    }

    try {
      const videoConstraints: MediaTrackConstraints =
        facingMode === 'environment'
          ? { facingMode: { ideal: facingMode } }
          : { facingMode: { ideal: facingMode }, ...frontResolution }
      return await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      })
    } catch {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode },
        audio: false,
      })
    }
  }

  static async startCamera(
    videoElement: HTMLVideoElement,
    facingMode: CameraFacingMode = 'user'
  ): Promise<MediaStream> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Camera MediaDevices API is not supported in this browser')
    }

    const requestId = ++this.startRequestId

    // Release previous stream and detach video element before opening the next camera
    this.stopStreamTracks(this.currentStream)
    this.currentStream = null
    if (this.currentVideoElement && this.currentVideoElement !== videoElement) {
      try {
        this.currentVideoElement.pause()
      } catch {}
      this.currentVideoElement.srcObject = null
    }
    try {
      videoElement.pause()
    } catch {}
    videoElement.srcObject = null

    // Optimistically align mirror state with requested facingMode until hardware track resolves
    this.currentFacingMode = facingMode
    this.currentMirrored = facingMode === 'user'

    const stream = await this.acquireStream(facingMode)

    // If superseded by another startCamera or stopCamera call while awaiting, release immediately
    if (requestId !== this.startRequestId) {
      this.stopStreamTracks(stream)
      return stream
    }

    const track = this.getPrimaryVideoTrack(stream)
    const settings = typeof track?.getSettings === 'function' ? track.getSettings() : undefined
    if (settings?.deviceId) {
      this.lastDeviceId = settings.deviceId
    }

    this.currentStream = stream
    this.currentVideoElement = videoElement
    this.currentFacingMode =
      settings?.facingMode === 'environment'
        ? 'environment'
        : settings?.facingMode === 'user'
        ? 'user'
        : facingMode
    this.currentMirrored = this.detectShouldMirror(stream, facingMode)

    // Ensure rear camera starts at natural un-zoomed 1x FOV when hardware zoom is supported
    if (this.currentFacingMode === 'environment') {
      await this.normalizeRearZoom(stream)
    }

    videoElement.srcObject = stream
    await videoElement.play()

    return stream
  }

  static stopCamera(): void {
    this.startRequestId++
    this.stopStreamTracks(this.currentStream)
    this.currentStream = null
    if (this.currentVideoElement) {
      try {
        this.currentVideoElement.pause()
      } catch {}
      this.currentVideoElement.srcObject = null
      this.currentVideoElement = null
    }
  }

  static captureFrame(
    videoElement: HTMLVideoElement,
    mirrored: boolean = this.currentMirrored
  ): string {
    const videoW = videoElement.videoWidth || 800
    const videoH = videoElement.videoHeight || 600

    // Center-crop upright display dimensions into 4:3 photobooth frame
    const targetAspect = 4 / 3
    const actualAspect = videoW / videoH

    let cropW = videoW
    let cropH = videoH
    let cropX = 0
    let cropY = 0

    if (actualAspect > targetAspect) {
      cropW = Math.round(videoH * targetAspect)
      cropX = Math.round((videoW - cropW) / 2)
    } else {
      cropH = Math.round(videoW / targetAspect)
      cropY = Math.round((videoH - cropH) / 2)
    }

    const rawCanvas = document.createElement('canvas')
    rawCanvas.width = cropW
    rawCanvas.height = cropH
    const rawCtx = rawCanvas.getContext('2d')
    if (rawCtx) {
      // Blit full video frame with identity CTM (5-arg drawImage avoids mobile rotated-video sub-rect UV flip bugs)
      rawCtx.drawImage(videoElement, -cropX, -cropY, videoW, videoH)
    }

    if (!mirrored) {
      return rawCanvas.toDataURL('image/jpeg', 0.95)
    }

    const outCanvas = document.createElement('canvas')
    outCanvas.width = cropW
    outCanvas.height = cropH
    const outCtx = outCanvas.getContext('2d')
    if (outCtx) {
      outCtx.translate(cropW, 0)
      outCtx.scale(-1, 1)
      outCtx.drawImage(rawCanvas, 0, 0)
    }

    return outCanvas.toDataURL('image/jpeg', 0.95)
  }
}
