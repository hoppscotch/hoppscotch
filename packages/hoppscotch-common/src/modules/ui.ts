import { HoppModule } from "."
import { plugin as HoppUI, HoppUIPluginOptions } from "@hoppscotch/ui"
import { useKeybindingDisabler } from "~/helpers/keybindings"
import { useI18n } from "vue-i18n"
import {
  installModalFocusTrap,
  onModalClosed,
  onModalOpened,
} from "~/helpers/modalFocus"
const { disableKeybindings, enableKeybindings } = useKeybindingDisabler()

import "@hoppscotch/ui/style.css"

const HoppUIOptions: HoppUIPluginOptions = {
  t: (key: string) => useI18n().t(key).toString(),
  onModalOpen: () => {
    disableKeybindings()
    onModalOpened()
  },
  onModalClose: () => {
    enableKeybindings()
    onModalClosed()
  },
}

export default <HoppModule>{
  onVueAppInit(app) {
    installModalFocusTrap()

    // disable eslint for this line. it's a hack because there's some unknown type error
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore
    app.use(HoppUI, HoppUIOptions)
  },
}
