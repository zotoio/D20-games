import type { DialogueLine } from "./voices.ts";

export interface BorrowedBeatOption {
  readonly id: string;
  readonly label: string;
  readonly maraLine: string;
  readonly noraReplyFirst: string;
  readonly noraReplyRewound: string;
  readonly noraReplyDeepLoop: string;
  readonly candid: boolean;
}

export interface BorrowedBeat {
  readonly index: number;
  readonly prompt: string;
  readonly noraOpening: readonly string[];
  readonly options: readonly [BorrowedBeatOption, BorrowedBeatOption];
}

export interface BorrowedContext {
  readonly rewinds: number;
  readonly halvesReunited: boolean;
  readonly swappedFourteen: boolean;
  readonly floodedCellar: boolean;
  readonly noraNoticedStair: boolean;
  readonly tideBalanced: boolean;
}

/**
 * Act V Scene 18 ("Borrowed Hours") kitchen-table dialogue.
 * Every rewind mutates Nora's opening and reply because she remembers Mara's earlier pass.
 */
export const BORROWED_BEATS: readonly BorrowedBeat[] = [
  {
    index: 0,
    prompt: "The kettle clicks off. Nora sets two chipped mugs down and stares at the brass watch beside your cuff.",
    noraOpening: [
      "You've been in Saltmere four hours. Mrs. Hale saw your coat at Stop 7 before you even knocked here.",
      "Hold on. You already came through that porch door ten minutes ago — same wet sleeve, same speech lined up behind your teeth.",
      "That's the third time the kettle has clicked off at half past two, Mara. Put the watch back in your pocket or put it on the table where I can see it.",
      "Four passes at one mug of tea. Do you hear how the second hand scrapes when you drag us back? My wrists are starting to ache from pouring it.",
    ],
    options: [
      {
        id: "admit_avoidance",
        label: "Say you walked Harbour Road because you didn't know what to carry through the door",
        maraLine: "I did the rounds first because I had forms for Tomas and Calum, and nothing written down for you.",
        noraReplyFirst: "At least that sounds like you. Not a county memo.",
        noraReplyRewound:
          "Last time you blamed the ferry timetable. Now it's forms. Which one do you actually want sitting between us?",
        noraReplyDeepLoop:
          "You've tried three excuses and now you're trying plain speech like it's a fourth key on a ring. Sit down before the tea skins over.",
        candid: true,
      },
      {
        id: "cite_shift_schedule",
        label: "Blame the council audit and the late coastal timetable",
        maraLine: "County wanted the winter sheets reconciled by midnight. I came straight up the hill once Hector signed off.",
        noraReplyFirst: "Funny how county always needs you on the exact week a roof leaks at No. 14.",
        noraReplyRewound:
          "You said that exact line before the clock ticked backwards, Mara. Even the pause before 'midnight' was identical.",
        noraReplyDeepLoop:
          "Stop rehearsing county schedules at my table. I already heard that version twice and it didn't dry the hallway either time.",
        candid: false,
      },
    ],
  },
  {
    index: 1,
    prompt: "Nora slides Father's damp harbour notebook three inches across the oilcloth.",
    noraOpening: [
      "The November entries stop mid-column. You signed the transfer out of Saltmere six days after he dropped the pen.",
      "Wait — you're reaching for the notebook before I've even pushed it. You already read page forty-two in the pass you erased, didn't you?",
      "Don't touch the brass crown on that watch again. Tell me what you remember about November without checking which answer makes me yell less.",
      "Every time you wind us back, the ink on page forty-two gets fainter. You're wearing out the one winter we actually have left.",
    ],
    options: [
      {
        id: "stay_with_november",
        label: "Name the week you left without tidying it up",
        maraLine: "I packed two crates while he was asleep in the front chair and told myself a clerk's salary from inland would cover the coal bill.",
        noraReplyFirst: "The coal bill got paid. The kitchen stayed cold anyway. ...Thanks for not saying you had no choice.",
        noraReplyRewound:
          "That wasn't what you said five minutes ago. Five minutes ago you told me I never called. I liked you better just now, even if my stomach's still knotted.",
        noraReplyDeepLoop:
          "It took you four rewinds to say two plain sentences. Leave that one on the table. Don't polish the corners off it.",
        candid: true,
      },
      {
        id: "deflect_onto_nora",
        label: "Point out Nora never answered your winter letters",
        maraLine: "I posted four envelopes from the depot with return stamps inside. You could have put two lines on the back of a bill.",
        noraReplyFirst: "I was mopping cellar water and arguing with Calum over slipway fees. I didn't have tidy two-line letters in me.",
        noraReplyRewound:
          "You already tried pinning the postage on me once, Mara. Rewinding doesn't turn four unanswered stamps into a clean conscience.",
        noraReplyDeepLoop:
          "Same accusation, softer tone. If you're going to keep turning the watch until I agree with you, you'll be sitting at 02:30 until July.",
        candid: false,
      },
    ],
  },
  {
    index: 2,
    prompt: "Dawn grey edges the scullery glass. The brass watch ticks loudly beside the sugar bowl.",
    noraOpening: [
      "The 06:15 ferry blows its first whistle in three hours. Are you filling out another transfer slip, or are you actually looking at the house?",
      "You flinched before the foghorn even blew. How many mornings have you run through this room, Mara?",
      "My tea's cold again even though steam's still rising off yours. Whatever time you're borrowing, it's coming out of both of us.",
      "Look at the kitchen clock on the wall — the hands won't move past half past two anymore. Put the pocket watch down, Mara. Please.",
    ],
    options: [
      {
        id: "face_down_watch",
        label: "Turn the pocket watch face-down and offer concrete terms",
        maraLine: "I can't fix seven winters before breakfast. I can take the Thursday shift off, help clear the attic, and stop disappearing behind county paper.",
        noraReplyFirst: "Thursday's a start. Bring work gloves — the rafters are full of old gull nests and your father's tackle boxes.",
        noraReplyRewound:
          "Even after all that fiddling with the minute hand, you landed on Thursday and work gloves. Good. Keep the watch face-down.",
        noraReplyDeepLoop:
          "The wall clock just ticked to 02:31. Whatever we broke tonight, at least the second hand moved forward.",
        candid: true,
      },
      {
        id: "keep_winding_back",
        label: "Keep a finger on the watch crown in case the silence turns sharp",
        maraLine: "Give me fifteen minutes on the roof to sort the rest of the sheets. If I say it wrong now, we'll just lose another year.",
        noraReplyFirst: "You always think one more draft will keep the floorboards from creaking. Take your coat up to the roof then.",
        noraReplyRewound:
          "You already went up to the roof in the last loop, Mara. You came back down holding the exact same pen.",
        noraReplyDeepLoop:
          "You aren't talking to me anymore; you're auditing me. Go up to the roof and catch your breath if that's easier than sitting still — the kettle won't go anywhere.",
        candid: false,
      },
    ],
  },
];

export function buildBorrowedContextLines(ctx: BorrowedContext): DialogueLine[] {
  const lines: DialogueLine[] = [];
  if (!ctx.halvesReunited) {
    lines.push({
      speaker: "nora",
      text: "I set three mugs out by mistake. One of you keeps talking at the doorframe while the other checks the latch.",
    });
  }
  if (ctx.swappedFourteen) {
    lines.push({
      speaker: "nora",
      text: "And before we start — I know you peeled the 14 off the porch. Mrs. Kemp's sideboard doesn't even fit our carpet.",
    });
  } else if (ctx.floodedCellar) {
    lines.push({
      speaker: "nora",
      text: "My boots are still soaked from that chorus you taught the lane. Clever way to float a cellar key, mind.",
    });
  } else if (ctx.noraNoticedStair) {
    lines.push({
      speaker: "nora",
      text: "I left a chalk cross on the fourth step after you made it creak. Strange how ten years of stepping over a hole stops the second you look at it.",
    });
  }
  if (ctx.tideBalanced) {
    lines.push({
      speaker: "nora",
      text: "Calum rang the bakery before you climbed the hill. Said someone finally ruled a straight black line under the bay ledger.",
    });
  }
  return lines;
}

export function getNoraBeatOpening(beat: BorrowedBeat, rewinds: number): string {
  const idx = Math.min(rewinds, beat.noraOpening.length - 1);
  return beat.noraOpening[idx] ?? beat.noraOpening[0]!;
}

export function getNoraBeatReply(option: BorrowedBeatOption, rewinds: number): string {
  if (rewinds === 0) return option.noraReplyFirst;
  if (rewinds === 1) return option.noraReplyRewound;
  return option.noraReplyDeepLoop;
}
