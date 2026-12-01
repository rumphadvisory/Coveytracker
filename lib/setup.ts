// "Get set up" checklist shown on Home until a property is fully set up. Plain steps, each with
// why it matters and where to do it. Pure so it can be tested.

export interface SetupState {
  hasLocation: boolean;
  hasBoundary: boolean;
  courses: number;
  coursesOutlined: number;
  dogs: number;
  seasonConfirmed: boolean;
  /** Members plus pending invites; null while unknown (offline). */
  teamSize: number | null;
  offlineSaved: boolean;
  /** Public land or a lease: no outline or courses to draw; the team is a hunting group. */
  hunter?: boolean;
}

export interface SetupStep {
  id: string;
  icon: string;
  title: string;
  why: string;
  cta: string;
  href: string;
  done: boolean;
}

export function setupSteps(s: SetupState): SetupStep[] {
  const steps: SetupStep[] = [
    {
      id: "location",
      icon: "location_on",
      title: "Set the property's location",
      why: "Centers your maps and weather, and tells the app which state's season applies.",
      cta: "Set location",
      href: "/manage",
      done: s.hasLocation,
    },
    {
      id: "boundary",
      icon: "polyline",
      title: "Outline the property",
      why: "Upload a file from Google Earth or onX, paste corner points, or draw it on the map. Acres are worked out for you.",
      cta: "Outline it",
      href: "/boundaries",
      done: s.hasBoundary,
    },
    s.courses === 0
      ? {
          id: "courses",
          icon: "landscape",
          title: "Add your courses",
          why: "Courses are the areas you hunt. Add their names, then draw each one on the map.",
          cta: "Add courses",
          href: "/manage",
          done: false,
        }
      : {
          id: "courses",
          icon: "landscape",
          title: "Draw your course outlines",
          why: `${s.coursesOutlined} of ${s.courses} course${s.courses === 1 ? "" : "s"} drawn. Field Mode then picks the course you're standing in.`,
          cta: "Draw courses",
          href: "/boundaries",
          done: s.coursesOutlined >= s.courses,
        },
    {
      id: "dogs",
      icon: "pets",
      title: "Add your dogs",
      why: "Just their names. Contacts and Garmin tracks then build each dog's record.",
      cta: "Add dogs",
      href: "/manage",
      done: s.dogs > 0,
    },
    {
      id: "season",
      icon: "event",
      title: "Confirm your season dates",
      why: "Suggested from your state's regulations. They drive the countdown, calendar and harvest pacing.",
      cta: "Confirm",
      href: "/manage#season",
      done: s.seasonConfirmed,
    },
    {
      id: "team",
      icon: "group_add",
      title: "Invite your team",
      why: "Handlers log hunts and marks; managers also set up dogs and courses. Everyone's records stay with the property.",
      cta: "Invite",
      href: "/manage",
      done: (s.teamSize ?? 0) > 1,
    },
    {
      id: "offline",
      icon: "download_for_offline",
      title: "Save maps for offline",
      why: "Download the property's topo maps on Wi-Fi so the map works where there's no signal.",
      cta: "Save maps",
      href: "/map",
      done: s.offlineSaved,
    },
  ];
  let out = steps;
  if (s.hunter) {
    out = steps
      .filter((x) => x.id !== "boundary" && x.id !== "courses")
      .map((x) =>
        x.id === "location"
          ? { ...x, title: "Set where you hunt", why: "Centers your maps and weather, and tells the app which state's season and bag limit apply." }
          : x.id === "season"
            ? { ...x, why: "Suggested from your state's regulations. They drive the countdown and the daily bag limit." }
            : x.id === "team"
              ? { ...x, title: "Invite your hunting group", why: "Optional. Everyone in the group sees the same marks and hunts. Nobody else does." }
              : x.id === "offline"
                ? { ...x, why: "Download topo maps of the area on Wi-Fi so the map works where there's no signal." }
                : x,
      );
  }
  // Team size unknown (offline): leave that step out rather than nag.
  return s.teamSize == null ? out.filter((x) => x.id !== "team") : out;
}
