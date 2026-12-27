import type { ReactNode } from 'react'
import { channelColor } from '../lib/graph'
import type { Resume } from '../lib/resume'

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-12 gap-y-1 border-t border-line py-4 md:grid-cols-[1fr_1.4fr]">
      <dt className="text-dim">{term}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** One block per project that uses the skill, in that project's trace colour. */
function UsedIn({ skill, projects }: { skill: string; projects: Resume['projects'] }) {
  const users = projects.flatMap((project, channel) =>
    project.tech.includes(skill) ? [{ name: project.name, channel }] : [],
  )
  if (users.length === 0) return null
  const label = `Used in ${users.map((user) => user.name).join(', ')}`
  return (
    <span role="img" aria-label={label} title={label} className="ml-2 inline-flex gap-0.5">
      {users.map((user) => (
        <span
          key={user.channel}
          className="h-3 w-1.5"
          style={{ background: channelColor(user.channel) }}
        />
      ))}
    </span>
  )
}

export function Background({ resume }: { resume: Resume }) {
  return (
    <>
      <section aria-labelledby="skills">
        <h2 id="skills" className="section-heading">
          Skills
        </h2>
        <p className="mt-3 text-dim">Coloured bars show which of the projects above use each one.</p>
        <dl className="mt-8">
          {resume.skills.map((group) => (
            <Row key={group.category} term={group.category}>
              <ul className="flex flex-wrap gap-x-7 gap-y-1">
                {group.items.map((skill) => (
                  <li key={skill} className="whitespace-nowrap">
                    {skill}
                    <UsedIn skill={skill} projects={resume.projects} />
                  </li>
                ))}
              </ul>
            </Row>
          ))}
        </dl>
      </section>

      <section aria-labelledby="education">
        <h2 id="education" className="section-heading">
          Education and hackathons
        </h2>
        <dl className="mt-8">
          {resume.education.map((entry) => (
            <Row
              key={entry.degree}
              term={`${entry.start} to ${entry.end}${entry.expected ? ' (expected)' : ''}`}
            >
              <p className="font-medium">{entry.degree}</p>
              <p className="text-dim">
                {entry.institution}, {entry.location}
              </p>
            </Row>
          ))}
          {resume.hackathons.map((entry) => (
            <Row key={entry.name} term={entry.date}>
              <p className="font-medium">{entry.name}</p>
              <p className="text-dim">{entry.venue}</p>
              <p className="mt-1">{entry.contributions.join(', ')}</p>
            </Row>
          ))}
        </dl>
      </section>
    </>
  )
}
