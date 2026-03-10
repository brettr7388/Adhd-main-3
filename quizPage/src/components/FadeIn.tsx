import { motion , type MotionProps } from "framer-motion";
import type { ReactNode } from "react";

type Props = {
    children: ReactNode;
} & MotionProps;

export default function FadeIn({ children, ...rest } : Props) {
    return (
        <motion.div
            style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "24px"
            }}
            initial={{ opacity: 0, scale: 0.95, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.75, ease: "easeOut" }}
            {...rest}
        >
            {children}
        </motion.div>
    );
}