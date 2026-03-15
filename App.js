import AsyncStorage from "@react-native-async-storage/async-storage";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  Easing,
  LayoutAnimation,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  Vibration,
  View,
} from "react-native";

const HIGH_SCORE_KEY = "endless-tap-circle-high-score";
const SOUND_ENABLED_KEY = "endless-tap-circle-sound-enabled";
const MAX_MISSES = 3;
const PERFECT_TAP_MS = 250;
const SCREEN = Dimensions.get("window");

function getComboMultiplier(streak) {
  if (streak >= 12) {
    return 3;
  }
  if (streak >= 5) {
    return 2;
  }
  return 1;
}

function getCircleDuration(score) {
  if (score >= 50) {
    return 600;
  }
  if (score >= 25) {
    return 800;
  }
  if (score >= 10) {
    return 1000;
  }
  return 1200;
}

function getCircleSize(score) {
  if (score >= 45) {
    return 62;
  }
  if (score >= 25) {
    return 72;
  }
  return 86;
}

function getSpawnPosition(size, previousTarget, playfield) {
  const horizontalPadding = 24;
  const verticalPadding = 24;
  const minTravelDistance = 96;
  const fieldWidth = playfield?.width || SCREEN.width;
  const fieldHeight = playfield?.height || Math.max(240, SCREEN.height - 280);
  const maxX = Math.max(horizontalPadding, fieldWidth - size - horizontalPadding);
  const maxY = Math.max(verticalPadding, fieldHeight - size - verticalPadding);

  let position = {
    x: horizontalPadding + Math.random() * Math.max(1, maxX - horizontalPadding),
    y: verticalPadding + Math.random() * Math.max(1, maxY - verticalPadding),
  };

  if (!previousTarget) {
    return position;
  }

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const distance = Math.hypot(position.x - previousTarget.x, position.y - previousTarget.y);
    if (distance >= minTravelDistance) {
      break;
    }

    position = {
      x: horizontalPadding + Math.random() * Math.max(1, maxX - horizontalPadding),
      y: verticalPadding + Math.random() * Math.max(1, maxY - verticalPadding),
    };
  }

  return position;
}

export default function App() {
  const [phase, setPhase] = useState("menu");
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [misses, setMisses] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [target, setTarget] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [ripple, setRipple] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isNewHighScore, setIsNewHighScore] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [playfield, setPlayfield] = useState({
    width: SCREEN.width,
    height: Math.max(240, SCREEN.height - 280),
  });
  const timeoutRef = useRef(null);
  const targetRef = useRef(null);
  const rippleTimeoutRef = useRef(null);
  const feedbackTimeoutRef = useRef(null);
  const targetScale = useRef(new Animated.Value(0.86)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const timerProgress = useRef(new Animated.Value(1)).current;
  const feedbackOpacity = useRef(new Animated.Value(0)).current;
  const feedbackRise = useRef(new Animated.Value(0)).current;
  const rippleScale = useRef(new Animated.Value(0.35)).current;
  const rippleOpacity = useRef(new Animated.Value(0)).current;
  const scorePop = useRef(new Animated.Value(1)).current;
  const tapPlayer = useAudioPlayer(require("./assets/sounds/tap.wav"), {
    keepAudioSessionActive: true,
  });
  const perfectPlayer = useAudioPlayer(require("./assets/sounds/perfect.wav"), {
    keepAudioSessionActive: true,
  });
  const missPlayer = useAudioPlayer(require("./assets/sounds/miss.wav"), {
    keepAudioSessionActive: true,
  });
  const gameOverPlayer = useAudioPlayer(require("./assets/sounds/game-over.wav"), {
    keepAudioSessionActive: true,
  });

  useEffect(() => {
    let cancelled = false;

    AsyncStorage.getItem(HIGH_SCORE_KEY)
      .then((storedValue) => {
        if (!cancelled && storedValue) {
          setHighScore(Number(storedValue) || 0);
        }
      })
      .catch(() => {});

    AsyncStorage.getItem(SOUND_ENABLED_KEY)
      .then((storedValue) => {
        if (!cancelled && storedValue !== null) {
          setSoundEnabled(storedValue === "true");
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      if (feedbackTimeoutRef.current) {
        clearTimeout(feedbackTimeoutRef.current);
      }
      if (rippleTimeoutRef.current) {
        clearTimeout(rippleTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: "mixWithOthers",
      allowsRecording: false,
      shouldPlayInBackground: false,
      shouldRouteThroughEarpiece: false,
    }).catch(() => {});
  }, []);

  const persistHighScore = useCallback(async (value) => {
    try {
      await AsyncStorage.setItem(HIGH_SCORE_KEY, String(value));
    } catch {
      // Ignore persistence failures so the game remains playable.
    }
  }, []);

  const persistSoundPreference = useCallback(async (value) => {
    try {
      await AsyncStorage.setItem(SOUND_ENABLED_KEY, String(value));
    } catch {
      // Ignore persistence failures so the control never blocks gameplay.
    }
  }, []);

  const stopRoundTimer = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    timerProgress.stopAnimation();
  }, [timerProgress]);

  const playEffect = useCallback((player) => {
    if (!soundEnabled) {
      return;
    }

    try {
      player.seekTo(0);
      player.play();
    } catch {
      // Ignore playback failures so they never interrupt gameplay.
    }
  }, [soundEnabled]);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prevValue) => {
      const nextValue = !prevValue;
      void persistSoundPreference(nextValue);
      return nextValue;
    });
  }, [persistSoundPreference]);

  const triggerHaptic = useCallback(async (type) => {
    try {
      if (type === "perfect") {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        return;
      }

      if (type === "miss") {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        return;
      }

      if (type === "gameOver") {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        return;
      }

      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      // Ignore haptic failures so the game keeps running on unsupported devices.
    }
  }, []);

  const showFeedback = useCallback(
    (label, tone) => {
      if (feedbackTimeoutRef.current) {
        clearTimeout(feedbackTimeoutRef.current);
      }

      setFeedback({ label, tone, id: Date.now() });
      feedbackOpacity.setValue(0);
      feedbackRise.setValue(0);

      Animated.parallel([
        Animated.timing(feedbackOpacity, {
          toValue: 1,
          duration: 140,
          useNativeDriver: true,
        }),
        Animated.timing(feedbackRise, {
          toValue: 1,
          duration: 500,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();

      feedbackTimeoutRef.current = setTimeout(() => {
        Animated.timing(feedbackOpacity, {
          toValue: 0,
          duration: 160,
          useNativeDriver: true,
        }).start(() => setFeedback(null));
      }, 420);
    },
    [feedbackOpacity, feedbackRise]
  );

  const showRipple = useCallback((activeTarget) => {
    if (!activeTarget) {
      return;
    }

    if (rippleTimeoutRef.current) {
      clearTimeout(rippleTimeoutRef.current);
    }

    setRipple({
      x: activeTarget.x,
      y: activeTarget.y,
      size: activeTarget.size,
      id: Date.now(),
    });
    rippleScale.setValue(0.35);
    rippleOpacity.setValue(0.4);

    Animated.parallel([
      Animated.timing(rippleScale, {
        toValue: 1.8,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(rippleOpacity, {
        toValue: 0,
        duration: 320,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();

    rippleTimeoutRef.current = setTimeout(() => setRipple(null), 330);
  }, [rippleOpacity, rippleScale]);

  const animateTargetIn = useCallback(
    (duration) => {
      targetScale.setValue(0.86);
      pulseAnim.setValue(1);
      timerProgress.setValue(1);

      Animated.parallel([
        Animated.spring(targetScale, {
          toValue: 1,
          useNativeDriver: true,
          friction: 6,
          tension: 90,
        }),
        Animated.loop(
          Animated.sequence([
            Animated.timing(pulseAnim, {
              toValue: 1.05,
              duration: 280,
              useNativeDriver: true,
            }),
            Animated.timing(pulseAnim, {
              toValue: 1,
              duration: 280,
              useNativeDriver: true,
            }),
          ]),
          { iterations: 2 }
        ),
        Animated.timing(timerProgress, {
          toValue: 0,
          duration,
          easing: Easing.linear,
          useNativeDriver: false,
        }),
      ]).start();
    },
    [pulseAnim, targetScale, timerProgress]
  );

  const bumpScore = useCallback(() => {
    scorePop.setValue(0.92);
    Animated.spring(scorePop, {
      toValue: 1,
      friction: 5,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [scorePop]);

  const endGame = useCallback(
    async (finalScore) => {
      stopRoundTimer();
      setTarget(null);
      targetRef.current = null;
      setPhase("gameOver");
      playEffect(gameOverPlayer);
      void triggerHaptic("gameOver");

      if (finalScore > highScore) {
        setIsNewHighScore(true);
        setHighScore(finalScore);
        showFeedback("New Best", "perfect");
        await persistHighScore(finalScore);
      } else {
        setIsNewHighScore(false);
      }
    },
    [gameOverPlayer, highScore, persistHighScore, playEffect, showFeedback, stopRoundTimer, triggerHaptic]
  );

  const spawnTarget = useCallback(
    (currentScore) => {
      stopRoundTimer();
      const previousTarget = targetRef.current;
      const size = getCircleSize(currentScore);
      const duration = getCircleDuration(currentScore);
      const position = getSpawnPosition(size, previousTarget, playfield);
      const nextTarget = {
        id: Date.now(),
        size,
        duration,
        spawnedAt: Date.now(),
        ...position,
      };

      targetRef.current = nextTarget;
      setTarget(nextTarget);
      animateTargetIn(duration);

      timeoutRef.current = setTimeout(() => {
        setMisses((prevMisses) => {
          const nextMisses = prevMisses + 1;
          setStreak(0);
          showFeedback("Miss", "miss");
          void triggerHaptic("miss");

          if (nextMisses >= MAX_MISSES) {
            void endGame(currentScore);
            return nextMisses;
          }

          playEffect(missPlayer);
          spawnTarget(currentScore);
          return nextMisses;
        });
      }, duration);
    },
    [animateTargetIn, endGame, missPlayer, playEffect, playfield, showFeedback, stopRoundTimer]
  );

  const handlePlayfieldLayout = useCallback((event) => {
    const { width, height } = event.nativeEvent.layout;
    if (width <= 0 || height <= 0) {
      return;
    }

    setPlayfield((current) => {
      if (current.width === width && current.height === height) {
        return current;
      }

      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      return { width, height };
    });
  }, []);

  const startGame = useCallback(() => {
    stopRoundTimer();
    setScore(0);
    setMisses(0);
    setStreak(0);
    setBestStreak(0);
    setIsNewHighScore(false);
    setFeedback(null);
    setRipple(null);
    setPhase("playing");
    spawnTarget(0);
  }, [spawnTarget, stopRoundTimer]);

  const handleTapTarget = useCallback(() => {
    const activeTarget = targetRef.current;
    if (!activeTarget || phase !== "playing") {
      return;
    }

    stopRoundTimer();
    showRipple(activeTarget);
    Vibration.vibrate(10);
    bumpScore();

    const tapAge = Date.now() - activeTarget.spawnedAt;
    const perfect = tapAge <= PERFECT_TAP_MS;

    setStreak((prevStreak) => {
      const nextStreak = prevStreak + 1;
      const multiplier = getComboMultiplier(nextStreak);
      const basePoints = perfect ? 2 : 1;
      const points = basePoints * multiplier;

      setBestStreak((prevBest) => Math.max(prevBest, nextStreak));
      playEffect(perfect ? perfectPlayer : tapPlayer);
      void triggerHaptic(perfect ? "perfect" : "tap");
      showFeedback(
        perfect
          ? `Perfect +${points}`
          : multiplier > 1
            ? `Combo x${multiplier} +${points}`
            : `+${points}`,
        perfect ? "perfect" : "hit"
      );

      setScore((prevScore) => {
        const nextScore = prevScore + points;
        spawnTarget(nextScore);
        return nextScore;
      });

      return nextStreak;
    });
  }, [
    bumpScore,
    perfectPlayer,
    phase,
    playEffect,
    triggerHaptic,
    showFeedback,
    showRipple,
    spawnTarget,
    stopRoundTimer,
    tapPlayer,
  ]);

  const timerBarWidth = timerProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });
  const comboMultiplier = getComboMultiplier(streak);
  const comboCharge = Math.min(streak / 12, 1);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.container}>
        <View style={styles.backdropOrbLarge} />
        <View style={styles.backdropOrbSmall} />

        <View style={styles.header}>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Misses</Text>
            <Text style={styles.statValue}>
              {misses}/{MAX_MISSES}
            </Text>
          </View>

          <View style={styles.scoreWrap}>
            <Text style={styles.scoreLabel}>Score</Text>
            <Animated.Text style={[styles.scoreValue, { transform: [{ scale: scorePop }] }]}>
              {score}
            </Animated.Text>
            <View style={styles.streakBadge}>
              <Text style={styles.streakText}>Streak {streak}</Text>
            </View>
          </View>

          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Best</Text>
            <Text style={styles.statValue}>{highScore}</Text>
          </View>
        </View>

        <View style={styles.toolbar}>
          <Pressable onPress={toggleSound} style={styles.soundToggle}>
            <Text style={styles.soundToggleLabel}>Sound</Text>
            <Text style={styles.soundToggleValue}>{soundEnabled ? "On" : "Off"}</Text>
          </Pressable>
          {phase === "menu" && (
            <Pressable onPress={() => setShowPrivacy((prevValue) => !prevValue)} style={styles.soundToggle}>
              <Text style={styles.soundToggleLabel}>Privacy</Text>
              <Text style={styles.soundToggleValue}>{showPrivacy ? "Hide" : "View"}</Text>
            </Pressable>
          )}
        </View>

        {phase === "playing" && (
          <>
            <View style={styles.timerWrap}>
              <Animated.View style={[styles.timerBar, { width: timerBarWidth }]} />
            </View>

            <View style={styles.comboPanel}>
              <View style={styles.comboHeader}>
                <Text style={styles.comboLabel}>Combo</Text>
                <Text style={styles.comboValue}>x{comboMultiplier}</Text>
              </View>
              <View style={styles.comboTrack}>
                <View
                  style={[
                    styles.comboFill,
                    {
                      width: `${comboCharge * 100}%`,
                      backgroundColor: comboMultiplier >= 3 ? "#a45a16" : "#d97943",
                    },
                  ]}
                />
              </View>
              <Text style={styles.comboHint}>
                {comboMultiplier >= 3
                  ? "Maximum heat"
                  : comboMultiplier === 2
                    ? "Keep the streak for x3"
                    : "Reach 5 streak for x2"}
              </Text>
            </View>
          </>
        )}

        {phase === "menu" && (
          <View style={styles.centerCard}>
            <Text style={styles.eyebrow}>ENDLESS TAP CIRCLE</Text>
            <Text style={styles.title}>Tap fast. Build a streak. Chase a clean run.</Text>
            <Text style={styles.bodyText}>
              Perfect taps score double. Consecutive hits unlock combo multipliers.
              Every miss costs a life. The circle moves, speeds up, and shrinks as
              the round heats up.
            </Text>

            <View style={styles.chipRow}>
              <View style={styles.chip}>
                <Text style={styles.chipText}>Perfect +2</Text>
              </View>
              <View style={styles.chip}>
                <Text style={styles.chipText}>5 Hit Combo x2</Text>
              </View>
              <View style={styles.chip}>
                <Text style={styles.chipText}>12 Hit Combo x3</Text>
              </View>
              <View style={styles.chip}>
                <Text style={styles.chipText}>3 Miss Limit</Text>
              </View>
            </View>

            <Pressable onPress={startGame} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>Start Run</Text>
            </Pressable>

            {showPrivacy && (
              <View style={styles.privacyCard}>
                <Text style={styles.privacyTitle}>Privacy</Text>
                <Text style={styles.privacyBody}>
                  This game stores your high score and sound preference only on your device.
                  It does not require account sign-in, analytics, ads, or data sharing.
                </Text>
              </View>
            )}
          </View>
        )}

        <View onLayout={handlePlayfieldLayout} style={styles.playfield}>
          {phase === "playing" && target && (
            <>
              <Pressable
                onPress={handleTapTarget}
                style={[
                  styles.targetWrap,
                  {
                    left: target.x,
                    top: target.y,
                    width: target.size,
                    height: target.size,
                  },
                ]}
              >
                <Animated.View
                  style={[
                    styles.targetOuter,
                    {
                      width: target.size,
                      height: target.size,
                      borderRadius: target.size / 2,
                      transform: [{ scale: targetScale }, { scale: pulseAnim }],
                    },
                  ]}
                >
                  <View style={[styles.targetInner, { borderRadius: target.size / 2 }]} />
                </Animated.View>
              </Pressable>

              {ripple && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.ripple,
                    {
                      left: ripple.x,
                      top: ripple.y,
                      width: ripple.size,
                      height: ripple.size,
                      borderRadius: ripple.size / 2,
                      opacity: rippleOpacity,
                      transform: [{ scale: rippleScale }],
                    },
                  ]}
                />
              )}
            </>
          )}

          {phase === "playing" && feedback && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.feedbackWrap,
                {
                  opacity: feedbackOpacity,
                  transform: [
                    {
                      translateY: feedbackRise.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, -22],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Text
                style={[
                  styles.feedbackText,
                  feedback.tone === "perfect" && styles.feedbackPerfect,
                  feedback.tone === "miss" && styles.feedbackMiss,
                ]}
              >
                {feedback.label}
              </Text>
            </Animated.View>
          )}
        </View>

        {phase === "gameOver" && (
          <View style={styles.centerCard}>
            <Text style={styles.eyebrow}>RUN OVER</Text>
            <Text style={styles.title}>Final Score: {score}</Text>
            <Text style={styles.bodyText}>High Score: {highScore}</Text>
            {isNewHighScore && <Text style={styles.bestBadge}>New Best</Text>}
            <Text style={styles.bodyText}>Best Streak This Run: {bestStreak}</Text>
            <Text style={styles.bodyText}>
              Perfect taps were worth double, and long streaks pushed score multipliers higher.
            </Text>
            <Pressable onPress={startGame} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>Play Again</Text>
            </Pressable>
            <Pressable onPress={() => setPhase("menu")} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Back To Menu</Text>
            </Pressable>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f4efe4",
  },
  container: {
    flex: 1,
    backgroundColor: "#f4efe4",
  },
  backdropOrbLarge: {
    position: "absolute",
    top: -60,
    right: -40,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "#f7d6a7",
    opacity: 0.32,
  },
  backdropOrbSmall: {
    position: "absolute",
    bottom: 110,
    left: -50,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: "#ffd0c2",
    opacity: 0.3,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  toolbar: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: 20,
    marginTop: 12,
    gap: 10,
  },
  soundToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "#fff8ee",
    borderWidth: 1,
    borderColor: "#eadcc7",
  },
  soundToggleLabel: {
    color: "#8b6a52",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  soundToggleValue: {
    color: "#b35d27",
    fontSize: 13,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  scoreWrap: {
    alignItems: "center",
  },
  scoreLabel: {
    color: "#7c6655",
    fontSize: 14,
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  scoreValue: {
    color: "#1f1a17",
    fontSize: 42,
    fontWeight: "900",
    marginTop: 2,
  },
  streakBadge: {
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#fff8ee",
    borderWidth: 1,
    borderColor: "#ecd9bd",
  },
  streakText: {
    color: "#a25c2a",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  statCard: {
    minWidth: 84,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: "#fffaf0",
    borderWidth: 1,
    borderColor: "#e4d8c6",
  },
  statLabel: {
    color: "#8a7158",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  statValue: {
    color: "#2a211d",
    fontSize: 20,
    fontWeight: "700",
    marginTop: 4,
  },
  timerWrap: {
    height: 12,
    marginTop: 18,
    marginHorizontal: 20,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "#eadfcd",
  },
  timerBar: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: "#d85c3d",
  },
  comboPanel: {
    marginTop: 12,
    marginHorizontal: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
    backgroundColor: "#fff8ee",
    borderWidth: 1,
    borderColor: "#eadcc7",
  },
  comboHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  comboLabel: {
    color: "#8b6a52",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  comboValue: {
    color: "#b35d27",
    fontSize: 18,
    fontWeight: "900",
  },
  comboTrack: {
    height: 10,
    marginTop: 10,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "#efe3d2",
  },
  comboFill: {
    height: "100%",
    borderRadius: 999,
  },
  comboHint: {
    marginTop: 8,
    color: "#8d7664",
    fontSize: 12,
    fontWeight: "700",
  },
  privacyCard: {
    marginTop: 16,
    padding: 16,
    borderRadius: 20,
    backgroundColor: "#f8f1e4",
    borderWidth: 1,
    borderColor: "#ead7bb",
  },
  privacyTitle: {
    color: "#7d5a36",
    fontSize: 14,
    fontWeight: "900",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  privacyBody: {
    marginTop: 8,
    color: "#6d5948",
    fontSize: 14,
    lineHeight: 21,
  },
  playfield: {
    flex: 1,
    position: "relative",
    overflow: "hidden",
    marginTop: 8,
  },
  centerCard: {
    marginTop: 94,
    marginHorizontal: 20,
    padding: 24,
    borderRadius: 30,
    backgroundColor: "#fffaf0",
    borderWidth: 1,
    borderColor: "#e7d9c7",
    shadowColor: "#9e7759",
    shadowOpacity: 0.14,
    shadowRadius: 20,
    shadowOffset: {
      width: 0,
      height: 12,
    },
    elevation: 4,
  },
  eyebrow: {
    color: "#a36f3a",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.8,
    marginBottom: 10,
  },
  title: {
    color: "#1f1a17",
    fontSize: 31,
    lineHeight: 37,
    fontWeight: "900",
  },
  bodyText: {
    color: "#655245",
    fontSize: 16,
    lineHeight: 24,
    marginTop: 12,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 18,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#f7eddc",
    borderWidth: 1,
    borderColor: "#ead6b2",
  },
  chipText: {
    color: "#8b6234",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  primaryButton: {
    marginTop: 24,
    paddingVertical: 16,
    borderRadius: 999,
    backgroundColor: "#d85c3d",
    alignItems: "center",
    shadowColor: "#a14731",
    shadowOpacity: 0.24,
    shadowRadius: 12,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 4,
  },
  primaryButtonText: {
    color: "#fff8ee",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  secondaryButton: {
    marginTop: 12,
    paddingVertical: 15,
    borderRadius: 999,
    backgroundColor: "#f6ead9",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e7d3b7",
  },
  secondaryButtonText: {
    color: "#8f643a",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  targetWrap: {
    position: "absolute",
  },
  targetOuter: {
    backgroundColor: "#d85c3d",
    borderWidth: 6,
    borderColor: "#ffd9bf",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#9d452f",
    shadowOpacity: 0.24,
    shadowRadius: 14,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 8,
  },
  targetInner: {
    width: "52%",
    height: "52%",
    backgroundColor: "#fff7ec",
    opacity: 0.95,
  },
  ripple: {
    position: "absolute",
    borderWidth: 5,
    borderColor: "#ef8f72",
  },
  feedbackWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 20,
    alignItems: "center",
  },
  feedbackText: {
    color: "#c55438",
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  feedbackPerfect: {
    color: "#a06a13",
  },
  feedbackMiss: {
    color: "#8f6152",
  },
  bestBadge: {
    alignSelf: "flex-start",
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "#f8e7b8",
    color: "#8e6415",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
});
