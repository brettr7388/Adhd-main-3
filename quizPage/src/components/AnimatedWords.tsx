import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";

type Props = {
  text: string;
  className?: string;
  as?: React.ElementType; // "h1", "p", etc.
  delay?: number;                   // seconds
  wordStagger?: number;             // seconds between words
  animateOnce?: boolean;
};

export default function AnimatedWords({
  text,
  className,
  as = "div",
  delay = 0.1,
  wordStagger = 0.10,
  animateOnce = true,
}: Props) {
  const reduceMotion = useReducedMotion();
  const Tag: any = motion(as);
  const hasAnimatedRef = React.useRef(false);

  React.useEffect(() => {
    if (animateOnce) {
      hasAnimatedRef.current = true;
    }
  }, [animateOnce]);

  const words = React.useMemo(() => {
    // Preserve multiple spaces/newlines reasonably
    return text.split(/(\s+)/); // keeps spaces as tokens
  }, [text]);

  // If user prefers reduced motion, just render plain text
  if (reduceMotion) {
    const PlainTag = as as any;
    return <PlainTag className={className}>{text}</PlainTag>;
  }

  const container = {
    hidden: {},
    visible: {
      transition: {
        delayChildren: delay,
        staggerChildren: wordStagger,
      },
    },
  };

    const word = {
    hidden: { opacity: 0, filter: "blur(6px)", y: 6 },
    visible: {
        opacity: 1,
        filter: "blur(0px)",
        y: 0,
        transition: { duration: 0.22, ease: [0.2, 0, 0, 1] },
    },
    } as const;

  return (
    <Tag
      className={className}
      variants={container}
      initial={animateOnce && hasAnimatedRef.current ? false : "hidden"}
      animate={animateOnce && hasAnimatedRef.current ? false : "visible"}
    >
      {words.map((token, i) => {
        // spaces should not animate; keep them as normal text nodes
        if (/^\s+$/.test(token)) return <span key={i}>{token}</span>;

        return (
          <motion.span
            key={i}
            variants={word}
            style={{ display: "inline-block" }}
          > 
            {token}
          </motion.span>
        );
      })}
    </Tag>
  );
}
