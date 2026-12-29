import * as z from 'zod/mini';

// ---- Response Schemas ----

const LeagueCustLeagueSessions = z.object({
  mine: z.boolean(),
  subscribed: z.boolean(),
  sequence: z.number(),
  sessions: z.array(
    z.object({
      numDrivers: z.number(),
      numSpotters: z.number(),
      numSpectators: z.number(),
      numBroadcasters: z.number(),
      availableReservedBroadcasterSlots: z.number(),
      numSpectatorSlots: z.number(),
      availableSpectatorSlots: z.number(),
      canBroadcast: z.boolean(),
      canWatch: z.boolean(),
      canSpot: z.boolean(),
      elig: z.object({
        sessionFull: z.boolean(),
        canSpot: z.boolean(),
        canWatch: z.boolean(),
        canDrive: z.boolean(),
        hasSessPassword: z.boolean(),
        needsPurchase: z.boolean(),
        ownCar: z.boolean(),
        ownTrack: z.boolean(),
        purchaseSkus: z.array(z.number()),
        registered: z.boolean(),
      }),
      driverChanges: z.boolean(),
      restrictViewing: z.boolean(),
      maxUsers: z.number(),
      privateSessionId: z.number(),
      sessionId: z.optional(z.number()),
      subsessionId: z.optional(z.number()),
      passwordProtected: z.boolean(),
      sessionName: z.string(),
      sessionDesc: z.optional(z.string()),
      openRegExpires: z.optional(z.string()),
      launchAt: z.string(),
      fullCourseCautions: z.boolean(),
      numFastTows: z.number(),
      rollingStarts: z.boolean(),
      restarts: z.number(),
      multiclassType: z.number(),
      pitsInUse: z.optional(z.number()),
      carsLeft: z.optional(z.number()),
      maxDrivers: z.number(),
      hardcoreLevel: z.number(),
      practiceLength: z.number(),
      loneQualify: z.boolean(),
      qualifyLaps: z.number(),
      qualifyLength: z.number(),
      warmupLength: z.number(),
      raceLaps: z.number(),
      raceLength: z.number(),
      timeLimit: z.number(),
      restrictResults: z.boolean(),
      incidentLimit: z.number(),
      incidentWarnMode: z.number(),
      incidentWarnParam1: z.number(),
      incidentWarnParam2: z.number(),
      unsportConductRuleMode: z.number(),
      connectionBlackFlag: z.boolean(),
      luckyDog: z.boolean(),
      minTeamDrivers: z.number(),
      maxTeamDrivers: z.number(),
      qualifierMustStartRace: z.boolean(),
      driverChangeRule: z.number(),
      fixedSetup: z.boolean(),
      entryCount: z.number(),
      leagueId: z.number(),
      leagueName: z.string(),
      leagueSeasonId: z.number(),
      leagueSeasonName: z.optional(z.string()),
      sessionType: z.number(),
      orderId: z.number(),
      minLicenseLevel: z.number(),
      maxLicenseLevel: z.number(),
      status: z.number(),
      paceCarId: z.nullable(z.number()),
      paceCarClassId: z.nullable(z.number()),
      numOptLaps: z.number(),
      damageModel: z.number(),
      doNotPaintCars: z.boolean(),
      greenWhiteCheckeredLimit: z.number(),
      doNotCountCautionLaps: z.boolean(),
      consecCautionsSingleFile: z.boolean(),
      consecCautionWithinNlaps: z.number(),
      noLapperWaveArounds: z.boolean(),
      shortParadeLap: z.boolean(),
      startOnQualTire: z.boolean(),
      telemetryRestriction: z.number(),
      telemetryForceToDisk: z.number(),
      maxAiDrivers: z.number(),
      altAssetId: z.optional(z.number()),
      aiAvoidPlayers: z.boolean(),
      adaptiveAiEnabled: z.boolean(),
      adaptiveAiDifficulty: z.optional(z.number()),
      mustUseDiffTireTypesInRace: z.boolean(),
      startZone: z.boolean(),
      enablePitlaneCollisions: z.boolean(),
      disallowVirtualMirror: z.boolean(),
      maxVisorTearoffs: z.number(),
      categoryId: z.number(),
      category: z.string(),
      equalizeFuelFillTimes: z.optional(z.boolean()),
      sessionFull: z.optional(z.boolean()),
      host: z.object({
        custId: z.number(),
        displayName: z.string(),
        helmet: z.object({
          pattern: z.number(),
          color1: z.string(),
          color2: z.string(),
          color3: z.string(),
          faceType: z.number(),
          helmetType: z.number(),
        }),
      }),
      track: z.object({
        categoryId: z.number(),
        configName: z.optional(z.string()),
        trackId: z.number(),
        trackName: z.string(),
      }),
      weather: z.object({
        allowFog: z.boolean(),
        forecastOptions: z.optional(
          z.object({
            forecastType: z.number(),
            precipitation: z.number(),
            skies: z.number(),
            stopPrecip: z.number(),
            temperature: z.number(),
            weatherSeed: z.number(),
            windDir: z.number(),
            windSpeed: z.number(),
          }),
        ),
        precipOption: z.number(),
        relHumidity: z.number(),
        simulatedStartTime: z.string(),
        simulatedTimeMultiplier: z.number(),
        simulatedTimeOffsets: z.array(z.number()),
        skies: z.number(),
        tempUnits: z.number(),
        tempValue: z.number(),
        timeOfDay: z.number(),
        trackWater: z.number(),
        version: z.number(),
        weatherSummary: z.optional(
          z.object({
            maxPrecipRate: z.optional(z.number()),
            maxPrecipRateBeforeSession: z.optional(z.number()),
            maxPrecipRateBeforeSessionDesc: z.optional(z.string()),
            maxPrecipRateDesc: z.string(),
            precipChance: z.number(),
            precipChanceBeforeSession: z.optional(z.number()),
            skiesHigh: z.optional(z.number()),
            skiesLow: z.optional(z.number()),
            tempHigh: z.optional(z.number()),
            tempLow: z.optional(z.number()),
            tempUnits: z.optional(z.number()),
            windDir: z.optional(z.number()),
            windHigh: z.optional(z.number()),
            windLow: z.optional(z.number()),
            windUnits: z.optional(z.number()),
          }),
        ),
        weatherUrl: z.optional(z.string()),
        windDir: z.number(),
        windUnits: z.number(),
        windValue: z.number(),
        fog: z.optional(z.number()),
        type: z.optional(z.number()),
      }),
      trackState: z.object({
        leaveMarbles: z.boolean(),
        practiceRubber: z.number(),
        qualifyRubber: z.number(),
        raceRubber: z.number(),
        warmupRubber: z.number(),
      }),
      farm: z.object({
        farmId: z.number(),
        displayName: z.string(),
        imagePath: z.string(),
        displayed: z.boolean(),
      }),
      admins: z.array(
        z.object({
          custId: z.number(),
          displayName: z.string(),
          helmet: z.object({
            pattern: z.number(),
            color1: z.string(),
            color2: z.string(),
            color3: z.string(),
            faceType: z.number(),
            helmetType: z.number(),
          }),
        }),
      ),
      allowedTeams: z.array(z.unknown()),
      allowedLeagues: z.array(z.number()),
      cars: z.array(
        z.object({
          carId: z.number(),
          carName: z.string(),
          carClassId: z.number(),
          carClassName: z.string(),
          maxPctFuelFill: z.number(),
          weightPenaltyKg: z.number(),
          powerAdjustPct: z.number(),
          maxDryTireSets: z.number(),
          packageId: z.number(),
          qualSetupId: z.optional(z.number()),
          qualSetupFilename: z.optional(z.string()),
          raceSetupId: z.optional(z.number()),
          raceSetupFilename: z.optional(z.string()),
        }),
      ),
      registeredTeams: z.optional(z.array(z.number())),
      countByCarId: z.optional(z.record(z.string(), z.number())),
      countByCarClassId: z.optional(z.record(z.string(), z.number())),
      carTypes: z.array(
        z.object({
          carType: z.string(),
        }),
      ),
      trackTypes: z.array(
        z.object({
          trackType: z.string(),
        }),
      ),
      licenseGroupTypes: z.array(
        z.object({
          licenseGroupType: z.number(),
        }),
      ),
      eventTypes: z.array(
        z.object({
          eventType: z.number(),
        }),
      ),
      sessionTypes: z.array(
        z.object({
          sessionType: z.number(),
        }),
      ),
      canJoin: z.boolean(),
      image: z.optional(
        z.object({
          smallLogo: z.string(),
          largeLogo: z.nullable(z.string()),
        }),
      ),
      owner: z.boolean(),
      admin: z.boolean(),
      friends: z.optional(z.array(z.unknown())),
      watched: z.optional(z.array(z.unknown())),
      endTime: z.string(),
      teamEntryCount: z.number(),
      isHeatRacing: z.boolean(),
      populated: z.boolean(),
      broadcaster: z.boolean(),
      minIr: z.number(),
      maxIr: z.number(),
      aiMinSkill: z.optional(z.number()),
      aiMaxSkill: z.optional(z.number()),
      aiRosterName: z.optional(z.string()),
      heatSesInfo: z.optional(
        z.object({
          consolationDeltaMaxFieldSize: z.number(),
          consolationDeltaSessionLaps: z.number(),
          consolationDeltaSessionLengthMinutes: z.number(),
          consolationFirstMaxFieldSize: z.number(),
          consolationFirstSessionLaps: z.number(),
          consolationFirstSessionLengthMinutes: z.number(),
          consolationNumPositionToInvert: z.number(),
          consolationNumToConsolation: z.number(),
          consolationNumToMain: z.number(),
          consolationRunAlways: z.boolean(),
          consolationScoresChampPoints: z.boolean(),
          created: z.string(),
          custId: z.number(),
          description: z.optional(z.string()),
          heatCautionType: z.number(),
          heatInfoId: z.number(),
          heatInfoName: z.string(),
          heatLaps: z.number(),
          heatLengthMinutes: z.number(),
          heatMaxFieldSize: z.number(),
          heatNumFromEachToMain: z.number(),
          heatNumPositionToInvert: z.number(),
          heatScoresChampPoints: z.boolean(),
          heatSessionMinutesEstimate: z.number(),
          hidden: z.boolean(),
          mainLaps: z.number(),
          mainLengthMinutes: z.number(),
          mainMaxFieldSize: z.number(),
          mainNumPositionToInvert: z.number(),
          maxEntrants: z.number(),
          openPractice: z.boolean(),
          preMainPracticeLengthMinutes: z.number(),
          preQualNumToMain: z.number(),
          preQualPracticeLengthMinutes: z.number(),
          qualCautionType: z.number(),
          qualLaps: z.number(),
          qualLengthMinutes: z.number(),
          qualNumToMain: z.number(),
          qualOpenDelaySeconds: z.number(),
          qualScoresChampPoints: z.boolean(),
          qualScoring: z.number(),
          qualStyle: z.number(),
          raceStyle: z.number(),
        }),
      ),
      raceLengthType: z.optional(z.number()),
    }),
  ),
  success: z.boolean(),
  packageId: z.optional(z.number()),
});
const LeagueDirectory = z.object({
  resultsPage: z.array(
    z.object({
      leagueId: z.number(),
      ownerId: z.number(),
      leagueName: z.string(),
      created: z.string(),
      about: z.optional(z.string()),
      rosterCount: z.number(),
      recruiting: z.boolean(),
      isAdmin: z.boolean(),
      isMember: z.boolean(),
      pendingApplication: z.boolean(),
      pendingInvitation: z.boolean(),
      owner: z.object({
        custId: z.number(),
        displayName: z.string(),
        helmet: z.object({
          pattern: z.number(),
          color1: z.string(),
          color2: z.string(),
          color3: z.string(),
          faceType: z.number(),
          helmetType: z.number(),
        }),
        carNumber: z.nullable(z.string()),
        nickName: z.nullable(z.string()),
      }),
      url: z.optional(z.string()),
    }),
  ),
  success: z.boolean(),
  lowerbound: z.number(),
  upperbound: z.number(),
  rowCount: z.number(),
});
const LeagueGet = z.object({
  leagueId: z.number(),
  ownerId: z.number(),
  leagueName: z.string(),
  created: z.string(),
  hidden: z.boolean(),
  message: z.string(),
  about: z.string(),
  recruiting: z.boolean(),
  privateWall: z.boolean(),
  privateRoster: z.boolean(),
  privateSchedule: z.boolean(),
  privateResults: z.boolean(),
  isOwner: z.boolean(),
  isAdmin: z.boolean(),
  rosterCount: z.number(),
  owner: z.object({
    custId: z.number(),
    displayName: z.string(),
    helmet: z.object({
      pattern: z.number(),
      color1: z.string(),
      color2: z.string(),
      color3: z.string(),
      faceType: z.number(),
      helmetType: z.number(),
    }),
    carNumber: z.nullable(z.unknown()),
    nickName: z.nullable(z.unknown()),
  }),
  image: z.object({
    smallLogo: z.nullable(z.unknown()),
    largeLogo: z.nullable(z.unknown()),
  }),
  tags: z.object({
    categorized: z.array(
      z.object({
        categoryId: z.number(),
        name: z.string(),
        limit: z.nullable(z.number()),
        tags: z.array(
          z.object({
            tagId: z.number(),
            tagName: z.string(),
          }),
        ),
      }),
    ),
    notCategorized: z.array(z.unknown()),
  }),
  leagueApplications: z.array(z.unknown()),
  pendingRequests: z.array(z.unknown()),
  isMember: z.boolean(),
  isApplicant: z.boolean(),
  isInvite: z.boolean(),
  isIgnored: z.boolean(),
  roster: z.array(
    z.object({
      custId: z.number(),
      displayName: z.string(),
      helmet: z.object({
        pattern: z.number(),
        color1: z.string(),
        color2: z.string(),
        color3: z.string(),
        faceType: z.number(),
        helmetType: z.number(),
      }),
      owner: z.boolean(),
      admin: z.boolean(),
      leagueMailOptOut: z.boolean(),
      leaguePmOptOut: z.boolean(),
      leagueMemberSince: z.string(),
      carNumber: z.nullable(z.string()),
      nickName: z.nullable(z.string()),
      licenses: z.optional(
        z.array(
          z.object({
            categoryId: z.number(),
            category: z.string(),
            categoryName: z.string(),
            licenseLevel: z.number(),
            safetyRating: z.number(),
            cpi: z.number(),
            irating: z.number(),
            ttRating: z.number(),
            mprNumRaces: z.number(),
            color: z.string(),
            groupName: z.string(),
            groupId: z.number(),
            proPromotable: z.boolean(),
            seq: z.number(),
            mprNumTts: z.number(),
          }),
        ),
      ),
    }),
  ),
});
const LeagueGetPointsSystems = z.object({
  subscribed: z.boolean(),
  success: z.boolean(),
  pointsSystems: z.array(
    z.object({
      pointsSystemId: z.number(),
      name: z.string(),
      description: z.string(),
      leagueId: z.number(),
      retired: z.boolean(),
      iracingSystem: z.boolean(),
    }),
  ),
  seasonId: z.optional(z.number()),
  leagueId: z.number(),
});
const LeagueMembership = z.array(
  z.object({
    leagueId: z.number(),
    leagueName: z.string(),
    owner: z.boolean(),
    admin: z.boolean(),
    leagueMailOptOut: z.boolean(),
    leaguePmOptOut: z.boolean(),
    carNumber: z.nullable(z.string()),
    nickName: z.nullable(z.string()),
    league: z.optional(
      z.object({
        leagueId: z.number(),
        ownerId: z.number(),
        leagueName: z.string(),
        created: z.string(),
        hidden: z.boolean(),
        message: z.string(),
        about: z.string(),
        url: z.optional(z.string()),
        recruiting: z.boolean(),
        rules: z.optional(z.string()),
        privateWall: z.boolean(),
        privateRoster: z.boolean(),
        privateSchedule: z.boolean(),
        privateResults: z.boolean(),
        isOwner: z.boolean(),
        isAdmin: z.boolean(),
        rosterCount: z.number(),
        owner: z.object({
          custId: z.number(),
          displayName: z.string(),
          helmet: z.object({
            pattern: z.number(),
            color1: z.string(),
            color2: z.string(),
            color3: z.string(),
            faceType: z.number(),
            helmetType: z.number(),
          }),
          carNumber: z.nullable(z.string()),
          nickName: z.nullable(z.string()),
        }),
        image: z.object({
          smallLogo: z.nullable(z.string()),
          largeLogo: z.nullable(z.string()),
        }),
        tags: z.object({
          categorized: z.array(
            z.object({
              categoryId: z.number(),
              name: z.string(),
              limit: z.nullable(z.number()),
              tags: z.array(
                z.object({
                  tagId: z.number(),
                  tagName: z.string(),
                }),
              ),
            }),
          ),
          notCategorized: z.array(z.unknown()),
        }),
        leagueApplications: z.array(z.unknown()),
        pendingRequests: z.array(z.unknown()),
        isMember: z.boolean(),
        isApplicant: z.boolean(),
        isInvite: z.boolean(),
        isIgnored: z.boolean(),
        roster: z.array(
          z.object({
            custId: z.number(),
            displayName: z.string(),
            helmet: z.object({
              pattern: z.number(),
              color1: z.string(),
              color2: z.string(),
              color3: z.string(),
              faceType: z.number(),
              helmetType: z.number(),
            }),
            owner: z.boolean(),
            admin: z.boolean(),
            leagueMailOptOut: z.boolean(),
            leaguePmOptOut: z.boolean(),
            leagueMemberSince: z.string(),
            carNumber: z.nullable(z.string()),
            nickName: z.nullable(z.string()),
          }),
        ),
      }),
    ),
  }),
);
const LeagueRoster = z.object({
  type: z.string(),
  data: z.object({
    subscribed: z.boolean(),
    success: z.boolean(),
    rosterCount: z.number(),
    leagueId: z.number(),
  }),
  dataUrl: z.string(),
});
const LeagueSeasons = z.object({
  subscribed: z.boolean(),
  seasons: z.array(
    z.object({
      leagueId: z.number(),
      seasonId: z.number(),
      pointsSystemId: z.number(),
      seasonName: z.string(),
      active: z.boolean(),
      hidden: z.boolean(),
      numDrops: z.number(),
      noDropsOnOrAfterRaceNum: z.number(),
      pointsCars: z.array(
        z.object({
          carId: z.number(),
          carName: z.string(),
        }),
      ),
      driverPointsCarClasses: z.array(
        z.object({
          carClassId: z.number(),
          name: z.string(),
          carsInClass: z.array(
            z.object({
              carId: z.number(),
              carName: z.string(),
            }),
          ),
        }),
      ),
      teamPointsCarClasses: z.array(
        z.object({
          carClassId: z.number(),
          name: z.string(),
          carsInClass: z.array(
            z.object({
              carId: z.number(),
              carName: z.string(),
            }),
          ),
        }),
      ),
      pointsSystemName: z.string(),
      pointsSystemDesc: z.string(),
    }),
  ),
  success: z.boolean(),
  retired: z.boolean(),
  leagueId: z.number(),
});
const LeagueSeasonStandings = z.object({
  carClassId: z.number(),
  success: z.boolean(),
  seasonId: z.number(),
  carId: z.number(),
  standings: z.object({
    driverStandings: z.array(
      z.object({
        rownum: z.number(),
        position: z.number(),
        driver: z.object({
          custId: z.number(),
          displayName: z.string(),
          helmet: z.object({
            pattern: z.number(),
            color1: z.string(),
            color2: z.string(),
            color3: z.string(),
            faceType: z.number(),
            helmetType: z.number(),
          }),
        }),
        carNumber: z.nullable(z.string()),
        driverNickname: z.nullable(z.string()),
        wins: z.number(),
        averageStart: z.number(),
        averageFinish: z.number(),
        basePoints: z.number(),
        negativeAdjustments: z.number(),
        positiveAdjustments: z.number(),
        totalAdjustments: z.number(),
        totalPoints: z.number(),
      }),
    ),
    teamStandings: z.array(z.unknown()),
    driverStandingsCsvUrl: z.string(),
    teamStandingsCsvUrl: z.string(),
  }),
  leagueId: z.number(),
});
const LeagueSeasonSessions = z.object({
  success: z.boolean(),
  subscribed: z.boolean(),
  leagueId: z.number(),
  seasonId: z.number(),
  sessions: z.array(
    z.object({
      privateSessionId: z.number(),
      subsessionId: z.optional(z.number()),
      sessionId: z.optional(z.number()),
      loneQualify: z.boolean(),
      practiceLength: z.number(),
      qualifyLength: z.number(),
      qualifyLaps: z.number(),
      warmupLength: z.number(),
      raceLength: z.number(),
      raceLaps: z.number(),
      timeLimit: z.number(),
      launchAt: z.string(),
      status: z.number(),
      leagueId: z.number(),
      leagueSeasonId: z.number(),
      driverChanges: z.boolean(),
      maxDrivers: z.number(),
      hasResults: z.boolean(),
      entryCount: z.optional(z.number()),
      winner: z.optional(
        z.object({
          id: z.number(),
          name: z.optional(z.string()),
          flairId: z.optional(z.number()),
          flairName: z.optional(z.string()),
          flairShortname: z.optional(z.string()),
          helmet: z.optional(
            z.object({
              pattern: z.number(),
              color1: z.string(),
              color2: z.string(),
              color3: z.string(),
              faceType: z.number(),
              helmetType: z.number(),
            }),
          ),
        }),
      ),
      track: z.object({
        configName: z.optional(z.string()),
        trackId: z.number(),
        trackName: z.string(),
      }),
      weather: z.object({
        allowFog: z.boolean(),
        fog: z.number(),
        precipOption: z.number(),
        relHumidity: z.number(),
        skies: z.number(),
        tempUnits: z.number(),
        tempValue: z.number(),
        trackWater: z.number(),
        type: z.number(),
        version: z.number(),
        weatherVarInitial: z.number(),
        weatherVarOngoing: z.number(),
        windDir: z.number(),
        windUnits: z.number(),
        windValue: z.number(),
        weatherSummary: z.optional(
          z.object({
            maxPrecipRateDesc: z.string(),
            precipChance: z.number(),
            maxPrecipRate: z.optional(z.number()),
            maxPrecipRateBeforeSession: z.optional(z.number()),
            maxPrecipRateBeforeSessionDesc: z.optional(z.string()),
            precipChanceBeforeSession: z.optional(z.number()),
            skiesHigh: z.optional(z.number()),
            skiesLow: z.optional(z.number()),
            tempHigh: z.optional(z.number()),
            tempLow: z.optional(z.number()),
            tempUnits: z.optional(z.number()),
            windDir: z.optional(z.number()),
            windHigh: z.optional(z.number()),
            windLow: z.optional(z.number()),
            windUnits: z.optional(z.number()),
          }),
        ),
        weatherUrl: z.optional(z.string()),
      }),
      trackState: z.object({
        leaveMarbles: z.boolean(),
        practiceGripCompound: z.number(),
        practiceRubber: z.number(),
        qualifyGripCompound: z.number(),
        qualifyRubber: z.number(),
        raceGripCompound: z.number(),
        raceRubber: z.number(),
        warmupGripCompound: z.number(),
        warmupRubber: z.number(),
      }),
      heatSesInfo: z.optional(
        z.object({
          consolationDeltaMaxFieldSize: z.number(),
          consolationDeltaSessionLaps: z.number(),
          consolationDeltaSessionLengthMinutes: z.number(),
          consolationFirstMaxFieldSize: z.number(),
          consolationFirstSessionLaps: z.number(),
          consolationFirstSessionLengthMinutes: z.number(),
          consolationNumPositionToInvert: z.number(),
          consolationNumToConsolation: z.number(),
          consolationNumToMain: z.number(),
          consolationRunAlways: z.boolean(),
          consolationScoresChampPoints: z.boolean(),
          created: z.string(),
          custId: z.number(),
          heatCautionType: z.number(),
          heatInfoId: z.number(),
          heatInfoName: z.string(),
          heatLaps: z.number(),
          heatLengthMinutes: z.number(),
          heatMaxFieldSize: z.number(),
          heatNumFromEachToMain: z.number(),
          heatNumPositionToInvert: z.number(),
          heatScoresChampPoints: z.boolean(),
          heatSessionMinutesEstimate: z.number(),
          hidden: z.boolean(),
          mainLaps: z.number(),
          mainLengthMinutes: z.number(),
          mainMaxFieldSize: z.number(),
          mainNumPositionToInvert: z.number(),
          maxEntrants: z.number(),
          openPractice: z.boolean(),
          preMainPracticeLengthMinutes: z.number(),
          preQualNumToMain: z.number(),
          preQualPracticeLengthMinutes: z.number(),
          qualCautionType: z.number(),
          qualLaps: z.number(),
          qualLengthMinutes: z.number(),
          qualNumToMain: z.number(),
          qualOpenDelaySeconds: z.number(),
          qualScoresChampPoints: z.boolean(),
          qualScoring: z.number(),
          qualStyle: z.number(),
          raceStyle: z.number(),
          description: z.optional(z.string()),
        }),
      ),
      cars: z.array(
        z.object({
          carId: z.number(),
          carName: z.string(),
          carClassId: z.number(),
          carClassName: z.string(),
        }),
      ),
      winnerId: z.optional(z.number()),
      winnerName: z.optional(z.string()),
    }),
  ),
});

// ---- Response Types (inferred from schemas) ----

export type LeagueCustLeagueSessionsResponse = z.infer<typeof LeagueCustLeagueSessions>;
export type LeagueDirectoryResponse = z.infer<typeof LeagueDirectory>;
export type LeagueGetResponse = z.infer<typeof LeagueGet>;
export type LeagueGetPointsSystemsResponse = z.infer<typeof LeagueGetPointsSystems>;
export type LeagueMembershipResponse = z.infer<typeof LeagueMembership>;
export type LeagueRosterResponse = z.infer<typeof LeagueRoster>;
export type LeagueSeasonsResponse = z.infer<typeof LeagueSeasons>;
export type LeagueSeasonStandingsResponse = z.infer<typeof LeagueSeasonStandings>;
export type LeagueSeasonSessionsResponse = z.infer<typeof LeagueSeasonSessions>;

// ---- Parameter Validators ----

const leagueCustLeagueSessionsParams = z.object({
  mine: z.optional(z.boolean()), // If true, return only sessions created by this user.
  packageId: z.optional(z.number()), // If set, return only sessions using this car or track package ID. // maps to: package_id
});

const leagueDirectoryParams = z.object({
  search: z.optional(z.string()), // Will search against league name, description, owner, and league ID.
  tag: z.optional(z.string()), // One or more tags, comma-separated.
  restrictToMember: z.optional(z.boolean()), // If true include only leagues for which customer is a member. // maps to: restrict_to_member
  restrictToRecruiting: z.optional(z.boolean()), // If true include only leagues which are recruiting. // maps to: restrict_to_recruiting
  restrictToFriends: z.optional(z.boolean()), // If true include only leagues owned by a friend. // maps to: restrict_to_friends
  restrictToWatched: z.optional(z.boolean()), // If true include only leagues owned by a watched member. // maps to: restrict_to_watched
  minimumRosterCount: z.optional(z.number()), // If set include leagues with at least this number of members. // maps to: minimum_roster_count
  maximumRosterCount: z.optional(z.number()), // If set include leagues with no more than this number of members. // maps to: maximum_roster_count
  lowerbound: z.optional(z.number()), // First row of results to return.  Defaults to 1.
  upperbound: z.optional(z.number()), // Last row of results to return. Defaults to lowerbound + 39.
  sort: z.optional(z.string()), // One of relevance, leaguename, displayname, rostercount. displayname is owners's name. Defaults to relevance.
  order: z.optional(z.string()), // One of asc or desc.  Defaults to asc.
});

const leagueGetParams = z.object({
  leagueId: z.number(), // maps to: league_id
  includeLicenses: z.optional(z.boolean()), // For faster responses, only request when necessary. // maps to: include_licenses
});

const leagueGetPointsSystemsParams = z.object({
  leagueId: z.number(), // maps to: league_id
  seasonId: z.optional(z.number()), // If included and the season is using custom points (points_system_id:2) then the custom points option is included in the returned list. Otherwise the custom points option is not returned. // maps to: season_id
});

const leagueMembershipParams = z.object({
  custId: z.optional(z.number()), // If different from the authenticated member, the following restrictions apply: - Caller cannot be on requested customer's block list or an empty list will result; - Requested customer cannot have their online activity preference set to hidden or an empty list will result; - Only leagues for which the requested customer is an admin and the league roster is not private are returned. // maps to: cust_id
  includeLeague: z.optional(z.boolean()), // maps to: include_league
});

const leagueRosterParams = z.object({
  leagueId: z.number(), // maps to: league_id
  includeLicenses: z.optional(z.boolean()), // For faster responses, only request when necessary. // maps to: include_licenses
});

const leagueSeasonsParams = z.object({
  leagueId: z.number(), // maps to: league_id
  retired: z.optional(z.boolean()), // If true include seasons which are no longer active.
});

const leagueSeasonStandingsParams = z.object({
  leagueId: z.number(), // maps to: league_id
  seasonId: z.number(), // maps to: season_id
  carClassId: z.optional(z.number()), // maps to: car_class_id
  carId: z.optional(z.number()), // If car_class_id is included then the standings are for the car in that car class, otherwise they are for the car across car classes. // maps to: car_id
});

const leagueSeasonSessionsParams = z.object({
  leagueId: z.number(), // maps to: league_id
  seasonId: z.number(), // maps to: season_id
  resultsOnly: z.optional(z.boolean()), // If true include only sessions for which results are available. // maps to: results_only
});

// ---- Exported Parameter Types ----

export type LeagueCustLeagueSessionsParams = z.infer<typeof leagueCustLeagueSessionsParams>;
export type LeagueDirectoryParams = z.infer<typeof leagueDirectoryParams>;
export type LeagueGetParams = z.infer<typeof leagueGetParams>;
export type LeagueGetPointsSystemsParams = z.infer<typeof leagueGetPointsSystemsParams>;
export type LeagueMembershipParams = z.infer<typeof leagueMembershipParams>;
export type LeagueRosterParams = z.infer<typeof leagueRosterParams>;
export type LeagueSeasonsParams = z.infer<typeof leagueSeasonsParams>;
export type LeagueSeasonStandingsParams = z.infer<typeof leagueSeasonStandingsParams>;
export type LeagueSeasonSessionsParams = z.infer<typeof leagueSeasonSessionsParams>;

// ---- Exported Schemas ----

export {
  LeagueCustLeagueSessions,
  LeagueDirectory,
  LeagueGet,
  LeagueGetPointsSystems,
  LeagueMembership,
  LeagueRoster,
  LeagueSeasons,
  LeagueSeasonStandings,
  LeagueSeasonSessions,
};
