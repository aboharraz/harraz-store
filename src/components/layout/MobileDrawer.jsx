import { Drawer } from "../ui/Drawer.jsx";
// Mobile navigation drawer (Spec 3.2): a Drawer with navigation content supplied by the caller.
export function MobileDrawer({ open, onClose, title, closeLabel, children }) {
  return (<Drawer open={open} onClose={onClose} title={title} closeLabel={closeLabel}>{children}</Drawer>);
}
