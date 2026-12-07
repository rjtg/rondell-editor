import { validateDocument, type DocumentConfig } from './model'

export class EditorState {
  private before: DocumentConfig[] = []
  private after: DocumentConfig[] = []

  constructor(public document: DocumentConfig) {}

  get canUndo(): boolean { return this.before.length > 0 }
  get canRedo(): boolean { return this.after.length > 0 }

  edit(change: (draft: DocumentConfig) => void): void {
    const draft = structuredClone(this.document)
    change(draft)
    this.replace(validateDocument(draft))
  }

  replace(next: DocumentConfig): void {
    this.before.push(this.document)
    if (this.before.length > 50) this.before.shift()
    this.document = next
    this.after = []
  }

  undo(): void {
    const previous = this.before.pop()
    if (!previous) return
    this.after.push(this.document)
    this.document = { ...previous, currentStep: this.document.currentStep }
  }

  redo(): void {
    const next = this.after.pop()
    if (!next) return
    this.before.push(this.document)
    this.document = { ...next, currentStep: this.document.currentStep }
  }

  seek(step: number): void {
    this.document = { ...this.document, currentStep: step }
  }
}
