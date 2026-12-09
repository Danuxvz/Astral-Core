import Tag from "../ui/Tag"
import RichText from "../ui/RichText"

export default function TagTest() {
  return (
    <section
      style={{
        maxWidth: 820,
        margin: "2rem auto 4rem",
        padding: "1.5rem",
        background: "rgba(15, 25, 45, 0.92)",
        border: "1px solid #3b5998",
        borderRadius: 12,
        color: "#e0e8ff",
        position: "relative",
        zIndex: 1,
        display: "flex",
        flexDirection: "column",
        gap: "1.1rem",
      }}
    >
      <h3 style={{ margin: 0, color: "#7aa2f7" }}>Tag Test</h3>

      {/* ── 1. Default pills ────────────────────────────── */}
      <Row label="Default (no category)">
        <Tag slug="mig" />
        <Tag slug="dex" />
        <Tag slug="impr" />
      </Row>

      {/* ── 2. Pills with value chip ────────────────────── */}
      <Row label="With value chip">
        <Tag slug="mig" value="+2" />
        <Tag slug="range" value="3" values={{ value: 3 }} />
      </Row>

      {/* ── 3. Color / label overrides ──────────────────── */}
      <Row label="Overrides">
        <Tag slug="mig" bgColor="#0e7c66">
          STR
        </Tag>
        <Tag slug="dex" fgColor="#000" bgColor="#ffd166">
          Agility
        </Tag>
      </Row>

      {/* ── 4. Unknown slug ─────────────────────────────── */}
      <Row label="Unknown slug (fallback)">
        <Tag slug="does_not_exist" />
        <span style={{ fontSize: 12, color: "#6b7fa8" }}>
          ← default blue, label = slug, no tooltip
        </span>
      </Row>

      {/* ── 5. Reaction ────────────────────────────────── */}
      <Row label="Reaction  (clock · orange)">
        <Tag slug="reaction">Quick</Tag>
        <Tag slug="reaction">Reflexive</Tag>
      </Row>

      {/* ── 6. Restriction ─────────────────────────────── */}
      <Row label="Restriction  (lock · dark blue · yellow outline)">
        <Tag slug="restriction" values={{ requirement: "MIG" }}>
          MIG
        </Tag>
        <Tag slug="restriction" values={{ requirement: "Skill: Fireball" }}>
          Fireball
        </Tag>
      </Row>

      {/* ── 7. Requirement ─────────────────────────────── */}
      <Row label="Requirement  (exclamation · green · yellow outline)">
        <Tag slug="requirement" values={{ cost: "-2 PE" }}>
          -2 PE
        </Tag>
        <Tag slug="requirement" values={{ cost: "-1 SP" }}>
          -1 SP
        </Tag>
      </Row>

      {/* ── 8. Spec example: Anulas un efecto activo ───── */}
      <div>
        <strong style={{ color: "#9ab4e6", fontSize: 13 }}>
          Spec example (inline JSX):
        </strong>
        <p style={{ margin: "0.5rem 0 0" }}>
          Anulas un efecto activo{" "}
          <Tag slug="cost" value="-1 PE" values={{ value: "-1 PE" }} />
        </p>
      </div>

      {/* ── 9. RichText with mixed tags ─────────────────── */}
      <div>
        <strong style={{ color: "#9ab4e6", fontSize: 13 }}>
          RichText (single string, all tags at once):
        </strong>
        <p style={{ margin: "0.5rem 0 0" }}>
          <RichText
            text="Anulas un efecto activo [[cost:-1 PE]]. [[requirement|-2 PE]] [[restriction:MIG]] [[reaction|Quick]]."
            values={{
              value: "-1 PE",
              cost: "-2 PE",
              requirement: "MIG",
            }}
          />
        </p>
        <p style={{ margin: "0.4rem 0 0", fontSize: 12, color: "#6b7fa8" }}>
          Note: in RichText, <code>[[slug|Label]]</code> puts the label{" "}
          <em>inside</em> the pill; <code>[[slug:value]]</code> shows it as a
          separate chip.
        </p>
      </div>

      {/* ── 10. RichText — normal tags ──────────────────── */}
      <div>
        <strong style={{ color: "#9ab4e6", fontSize: 13 }}>
          RichText (default category tags):
        </strong>
        <p style={{ margin: "0.5rem 0 0" }}>
          <RichText
            text="Roll [[mig]] for damage. Range: [[range:3]]. Also [[dex|DX]] check."
            values={{ value: 3 }}
          />
        </p>
      </div>
    </section>
  )
}

/* Tiny helper so the test cases stay scannable */
function Row({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div>
      <strong style={{ color: "#9ab4e6", fontSize: 13 }}>{label}</strong>
      <p
        style={{
          display: "flex",
          gap: "0.5rem",
          flexWrap: "wrap",
          alignItems: "center",
          margin: "0.5rem 0 0",
        }}
      >
        {children}
      </p>
    </div>
  )
}