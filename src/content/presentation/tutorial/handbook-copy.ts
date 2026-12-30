import handbook from "./handbook.json" with {type: "json"};
import legacy from "./handbook-legacy.json" with {type: "json"};

// Earlier saves share the index and diagrams, with four rule sections from the original manual.
export const legacyHandbook = {
  ...handbook,
  chapters: handbook.chapters.map(chapter => ({
    ...chapter,
    sections: chapter.sections.map(section =>
      legacy.sections.find(item => item.chapter === chapter.id && item.id === section.id) ?? section
    ),
  })),
  figures: {...handbook.figures, ...legacy.figures},
};

export { handbook };
