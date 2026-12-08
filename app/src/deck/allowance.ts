import { api } from '../api'
import { toast } from '../components/Toast'
import { useStore } from '../state/store'

export const OUT_OF_SWIPES = "You're out of right swipes today 💔"

/** Ensures `me` is loaded and the daily right-swipe allowance is not used up. Toasts and returns false if not. */
export async function checkAllowance(): Promise<boolean> {
  let me = useStore.getState().me
  if (!me) {
    try {
      me = await api.me()
      useStore.getState().setMe(me)
    } catch {
      toast("Couldn't reach Moonmatch. Check your connection.", 'error')
      return false
    }
  }
  if (me.dailyAllowance - me.rightSwipesUsedToday <= 0) {
    toast(OUT_OF_SWIPES, 'error')
    return false
  }
  return true
}
