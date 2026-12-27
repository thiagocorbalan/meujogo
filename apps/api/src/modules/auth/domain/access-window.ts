export class AccessWindow {
  constructor(
    private readonly seconds: number,
    private readonly now: () => number = Date.now
  ) {}

  contains(moment: Date | null): boolean {
    if (!moment) return false
    const age = this.now() - moment.getTime()
    return age >= 0 && age < this.seconds * 1000
  }
}
