import type { CameraFacingMode } from '../core/types'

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
    const resolution = { width: { ideal: 1280 }, height: { ideal: 960 } }

    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { exact: facingMode }, ...resolution },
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
            (this.lastDeviceId && devices.find(d => d.deviceId !== this.lastDeviceId)) ||
            devices[facingMode === 'environment' ? 1 : 0]
          if (alternate?.deviceId) {
            return await navigator.mediaDevices.getUserMedia({
              video: { deviceId: { exact: alternate.deviceId }, ...resolution },
              audio: false,
            })
          }
        }
      } catch {
        // Continue to ideal facingMode fallback
      }
    }

    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingMode }, ...resolution },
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
      cropX = (videoW - cropW) / 2
    } else {
      cropH = Math.round(videoW / targetAspect)
      cropY = (videoH - cropH) / 2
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
