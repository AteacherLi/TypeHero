const teacherPort = port => Number(process.env.TEACHER_PORT || (Number(port)>55000 ? Number(port)-10000 : Number(port)+10000));
module.exports = {teacherPort};
