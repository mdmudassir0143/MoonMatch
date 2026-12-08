/** Which part of the app is reachable: Welcome when signed out, the tutorial once after sign-in, then the app. */
export function routeGuards(signedIn: boolean, tutorialSeen: boolean) {
  return {
    onboarding: !signedIn,
    tutorial: signedIn && !tutorialSeen,
    app: signedIn && tutorialSeen,
  }
}
